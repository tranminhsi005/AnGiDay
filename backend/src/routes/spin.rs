use std::collections::{HashMap, HashSet};

use axum::extract::rejection::QueryRejection;
use axum::extract::{Query, State};
use axum::Json;
use sqlx::{PgPool, Postgres, QueryBuilder};
use uuid::Uuid;

use crate::auth::OptionalUser;
use crate::error::AppError;
use crate::models::{
    Dish, DishKind, DishRow, MealTime, RerollTarget, SpinMode, SpinResponse, SpinStatus,
};
use crate::routes::dishes::parse_tags_param;
use crate::routes::AppState;

const MAX_SKIPPED_IDS: usize = 100;
const MAX_PRICE_BOUND: i64 = 200_000_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpinParams {
    pub mode: SpinMode,
    pub tags: Vec<String>,
    pub min: Option<i64>,
    pub max: Option<i64>,
    pub meal: Option<MealTime>,
    pub now_min: Option<i16>,
    pub rain: bool,
    pub no_seafood: bool,
    pub no_spicy: bool,
    pub vegetarian: bool,
    pub skipped: Vec<Uuid>,
    pub current_food: Option<Uuid>,
    pub current_drink: Option<Uuid>,
    pub reroll: Option<RerollTarget>,
}

impl SpinParams {
    pub fn from_query_map(map: &HashMap<String, String>) -> Result<Self, AppError> {
        let mode = match get_non_empty(map, "mode") {
            None => SpinMode::Combo,
            Some(raw) => SpinMode::parse(raw)
                .ok_or_else(|| AppError::bad_request("Chế độ quay không hợp lệ (food, drink, combo)."))?,
        };

        let tags = parse_tags_param(map)?;

        let min = match get_non_empty(map, "min") {
            None => None,
            Some(raw) => {
                let val = raw
                    .parse::<i64>()
                    .map_err(|_| AppError::bad_request("Giá tối thiểu phải là số nguyên."))?;
                if !(0..=MAX_PRICE_BOUND).contains(&val) {
                    return Err(AppError::bad_request("Giá tối thiểu nằm ngoài khoảng cho phép."));
                }
                Some(val)
            }
        };

        let max = match get_non_empty(map, "max") {
            None => None,
            Some(raw) => {
                let val = raw
                    .parse::<i64>()
                    .map_err(|_| AppError::bad_request("Giá tối đa phải là số nguyên."))?;
                if !(1..=MAX_PRICE_BOUND).contains(&val) {
                    return Err(AppError::bad_request("Giá tối đa nằm ngoài khoảng cho phép."));
                }
                Some(val)
            }
        };

        if let (Some(min_val), Some(max_val)) = (min, max) {
            if min_val > max_val {
                return Err(AppError::bad_request(
                    "Giá tối thiểu không được lớn hơn giá tối đa.",
                ));
            }
        }

        let meal = match get_non_empty(map, "meal") {
            None => None,
            Some(raw) => Some(
                MealTime::parse(raw)
                    .ok_or_else(|| AppError::bad_request("Buổi không hợp lệ (morning, noon, evening, late)."))?,
            ),
        };

        let now_min = match get_non_empty(map, "now_min") {
            None => None,
            Some(raw) => {
                let val = raw
                    .parse::<i16>()
                    .map_err(|_| AppError::bad_request("Tham số now_min phải là số nguyên (0–1439)."))?;
                if !(0..=1439).contains(&val) {
                    return Err(AppError::bad_request(
                        "Tham số now_min phải nằm trong khoảng 0 đến 1439.",
                    ));
                }
                Some(val)
            }
        };

        let rain = parse_bool_param(map, "rain")?;
        let no_seafood = parse_bool_param(map, "no_seafood")?;
        let no_spicy = parse_bool_param(map, "no_spicy")?;
        let vegetarian = parse_bool_param(map, "vegetarian")?;

        let skipped = parse_skipped_param(map)?;
        let current_food = parse_uuid_param(map, "current_food")?;
        let current_drink = parse_uuid_param(map, "current_drink")?;

        let reroll = match get_non_empty(map, "reroll") {
            None => None,
            Some(raw) => Some(
                RerollTarget::parse(raw)
                    .ok_or_else(|| AppError::bad_request("Tham số reroll không hợp lệ (food, drink)."))?,
            ),
        };

        match (mode, reroll) {
            (SpinMode::Food, Some(RerollTarget::Drink)) => {
                return Err(AppError::bad_request(
                    "Không thể quay lại đồ uống khi đang ở chế độ chỉ chọn món ăn.",
                ));
            }
            (SpinMode::Drink, Some(RerollTarget::Food)) => {
                return Err(AppError::bad_request(
                    "Không thể quay lại món ăn khi đang ở chế độ chỉ chọn đồ uống.",
                ));
            }
            (SpinMode::Food, Some(RerollTarget::Food)) if current_food.is_none() => {
                return Err(AppError::bad_request(
                    "Cần truyền current_food khi quay lại món ăn.",
                ));
            }
            (SpinMode::Drink, Some(RerollTarget::Drink)) if current_drink.is_none() => {
                return Err(AppError::bad_request(
                    "Cần truyền current_drink khi quay lại đồ uống.",
                ));
            }
            (SpinMode::Combo, Some(RerollTarget::Food | RerollTarget::Drink))
                if current_food.is_none() || current_drink.is_none() =>
            {
                return Err(AppError::bad_request(
                    "Cần truyền cả current_food và current_drink khi quay lại trong chế độ combo.",
                ));
            }
            _ => {}
        }

        Ok(Self {
            mode,
            tags,
            min,
            max,
            meal,
            now_min,
            rain,
            no_seafood,
            no_spicy,
            vegetarian,
            skipped,
            current_food,
            current_drink,
            reroll,
        })
    }
}

fn get_non_empty<'a>(map: &'a HashMap<String, String>, key: &str) -> Option<&'a str> {
    map.get(key)
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
}

fn parse_bool_param(map: &HashMap<String, String>, key: &str) -> Result<bool, AppError> {
    match get_non_empty(map, key) {
        None => Ok(false),
        Some("true" | "1") => Ok(true),
        Some("false" | "0") => Ok(false),
        Some(_) => Err(AppError::bad_request(format!(
            "Tham số {key} phải là boolean (true/false)."
        ))),
    }
}

fn parse_uuid_param(map: &HashMap<String, String>, key: &str) -> Result<Option<Uuid>, AppError> {
    match get_non_empty(map, key) {
        None => Ok(None),
        Some(raw) => Uuid::parse_str(raw)
            .map(Some)
            .map_err(|_| AppError::bad_request(format!("Tham số {key} không phải UUID hợp lệ."))),
    }
}

fn parse_skipped_param(map: &HashMap<String, String>) -> Result<Vec<Uuid>, AppError> {
    let Some(raw) = get_non_empty(map, "skipped") else {
        return Ok(Vec::new());
    };

    let mut seen = HashSet::new();
    let mut ids = Vec::new();
    for part in raw.split(',') {
        let trimmed = part.trim();
        if trimmed.is_empty() {
            continue;
        }
        let id = Uuid::parse_str(trimmed)
            .map_err(|_| AppError::bad_request("Danh sách skipped chứa ID không hợp lệ."))?;
        if seen.insert(id) {
            if ids.len() >= MAX_SKIPPED_IDS {
                return Err(AppError::bad_request(format!(
                    "Danh sách bỏ qua tối đa {MAX_SKIPPED_IDS} món."
                )));
            }
            ids.push(id);
        }
    }

    Ok(ids)
}

/// Kiểm tra quán mở cửa theo khung giờ `open_time..close_time` tại đúng phút `now_min` (0..=1439).
pub fn is_open_at_minute(open_time: i16, close_time: i16, now_min: i16) -> bool {
    if open_time < close_time {
        open_time <= now_min && now_min < close_time
    } else {
        now_min >= open_time || now_min < close_time
    }
}

/// Trọng số của một món theo đúng luật mục 4.3.
pub fn compute_weight(is_skipped: bool, rain: bool, is_soup: bool) -> f64 {
    let mut w = 1.0;
    if is_skipped {
        w *= 0.1;
    }
    if rain && is_soup {
        w *= 3.0;
    }
    w
}

/// Khoảng giá còn lại hợp lệ cho thẻ cần quay lại khi giữ nguyên thẻ kia trong combo.
///
/// Để `new.price_min + kept_min <= max` và `new.price_max + kept_max >= min`,
/// ta giải theo `new.price_min <= max - kept_min` và `new.price_max >= min - kept_max`.
pub fn remaining_budget_for_combo_reroll(
    min: Option<i64>,
    max: Option<i64>,
    kept_min: i32,
    kept_max: i32,
) -> (Option<i64>, Option<i64>) {
    (
        min.map(|m| m - i64::from(kept_max)),
        max.map(|m| m - i64::from(kept_min)),
    )
}

pub async fn spin(
    State(state): State<AppState>,
    OptionalUser(user): OptionalUser,
    raw: Result<Query<HashMap<String, String>>, QueryRejection>,
) -> Result<Json<SpinResponse>, AppError> {
    let pool = &state.pool;
    let user_id = user.map(|u| u.id);
    let Query(query_map) =
        raw.map_err(|_| AppError::bad_request("Tham số truy vấn không hợp lệ."))?;
    let params = SpinParams::from_query_map(&query_map)?;

    let response = match (params.mode, params.reroll) {
        (SpinMode::Food, None) => {
            match pick_single_dish(
                pool,
                DishKind::Food,
                &params,
                user_id,
                params.min,
                params.max,
                None,
            )
            .await?
            {
                Some(food) => SpinResponse::single_food(food, SpinStatus::Ok),
                None => SpinResponse::no_match(),
            }
        }
        (SpinMode::Drink, None) => {
            match pick_single_dish(
                pool,
                DishKind::Drink,
                &params,
                user_id,
                params.min,
                params.max,
                None,
            )
            .await?
            {
                Some(drink) => SpinResponse::single_drink(drink, SpinStatus::Ok),
                None => SpinResponse::no_match(),
            }
        }
        (SpinMode::Combo, None) => match pick_combo_pair(pool, &params, user_id).await? {
            Some((food, drink)) => SpinResponse::combo(food, drink, SpinStatus::Ok),
            None => SpinResponse::no_match(),
        },
        (SpinMode::Food, Some(RerollTarget::Food)) => {
            let current_id = params.current_food.expect("đã kiểm tra khi parse");
            match reroll_single(
                pool,
                DishKind::Food,
                current_id,
                &params,
                user_id,
                params.min,
                params.max,
            )
            .await?
            {
                Some((food, status)) => SpinResponse::single_food(food, status),
                None => SpinResponse::no_match(),
            }
        }
        (SpinMode::Drink, Some(RerollTarget::Drink)) => {
            let current_id = params.current_drink.expect("đã kiểm tra khi parse");
            match reroll_single(
                pool,
                DishKind::Drink,
                current_id,
                &params,
                user_id,
                params.min,
                params.max,
            )
            .await?
            {
                Some((drink, status)) => SpinResponse::single_drink(drink, status),
                None => SpinResponse::no_match(),
            }
        }
        (SpinMode::Combo, Some(target)) => reroll_combo(pool, target, &params, user_id).await?,
        (SpinMode::Food, Some(RerollTarget::Drink))
        | (SpinMode::Drink, Some(RerollTarget::Food)) => {
            unreachable!("đã chặn khi parse SpinParams")
        }
    };

    Ok(Json(response))
}

async fn reroll_single(
    pool: &PgPool,
    kind: DishKind,
    current_id: Uuid,
    params: &SpinParams,
    user_id: Option<Uuid>,
    min_price: Option<i64>,
    max_price: Option<i64>,
) -> Result<Option<(Dish, SpinStatus)>, AppError> {
    if let Some(new_dish) =
        pick_single_dish(pool, kind, params, user_id, min_price, max_price, Some(current_id))
            .await?
    {
        return Ok(Some((new_dish, SpinStatus::Ok)));
    }

    let kept =
        fetch_eligible_dish_by_id(pool, current_id, kind, params, user_id, min_price, max_price)
            .await?;
    Ok(kept.map(|dish| (dish, SpinStatus::OnlyOption)))
}

async fn reroll_combo(
    pool: &PgPool,
    target: RerollTarget,
    params: &SpinParams,
    user_id: Option<Uuid>,
) -> Result<SpinResponse, AppError> {
    let (current_food, current_drink) = (
        params.current_food.expect("đã kiểm tra khi parse"),
        params.current_drink.expect("đã kiểm tra khi parse"),
    );

    let (reroll_kind, reroll_id, kept_kind, kept_id) = match target {
        RerollTarget::Food => (DishKind::Food, current_food, DishKind::Drink, current_drink),
        RerollTarget::Drink => (DishKind::Drink, current_drink, DishKind::Food, current_food),
    };

    // Thẻ giữ lại không lọc giá đơn lẻ vì tổng giá combo quyết định hợp lệ ngân sách.
    let Some(kept) =
        fetch_eligible_dish_by_id(pool, kept_id, kept_kind, params, user_id, None, None).await?
    else {
        return Ok(SpinResponse::no_match());
    };

    let (eff_min, eff_max) =
        remaining_budget_for_combo_reroll(params.min, params.max, kept.price_min, kept.price_max);

    let Some((picked, status)) =
        reroll_single(pool, reroll_kind, reroll_id, params, user_id, eff_min, eff_max).await?
    else {
        return Ok(SpinResponse::no_match());
    };

    Ok(match target {
        RerollTarget::Food => SpinResponse::combo(picked, kept, status),
        RerollTarget::Drink => SpinResponse::combo(kept, picked, status),
    })
}

fn push_common_filters(
    qb: &mut QueryBuilder<'_, Postgres>,
    params: &SpinParams,
    user_id: Option<Uuid>,
) {
    qb.push("d.deleted_at IS NULL");

    if let Some(uid) = user_id {
        qb.push(
            " AND NOT EXISTS (SELECT 1 FROM user_blacklisted_dishes ub \
              WHERE ub.user_id = ",
        );
        qb.push_bind(uid);
        qb.push(" AND ub.dish_id = d.id)");
    }

    if !params.tags.is_empty() {
        qb.push(
            " AND EXISTS (SELECT 1 FROM dish_tags dt JOIN tags t ON t.id = dt.tag_id \
              WHERE dt.dish_id = d.id AND t.slug = ANY(",
        );
        qb.push_bind(params.tags.clone());
        qb.push("::TEXT[]))");
    }

    if let Some(now_min) = params.now_min {
        // Khi quay ở đúng buổi hiện tại, lọc chặt quán có giờ mở/đóng cửa phải đang mở tại phút now_min.
        qb.push(" AND ((d.open_time IS NOT NULL AND d.close_time IS NOT NULL AND ");
        qb.push("((d.open_time < d.close_time AND d.open_time <= ");
        qb.push_bind(now_min);
        qb.push(" AND ");
        qb.push_bind(now_min);
        qb.push(" < d.close_time) OR (d.open_time > d.close_time AND (");
        qb.push_bind(now_min);
        qb.push(" >= d.open_time OR ");
        qb.push_bind(now_min);
        qb.push(" < d.close_time))))");
        if let Some(meal) = params.meal {
            qb.push(" OR (d.open_time IS NULL AND d.close_time IS NULL AND d.meal_times @> ARRAY[");
            qb.push_bind(meal.as_str());
            qb.push("]::TEXT[]))");
        } else {
            qb.push(" OR (d.open_time IS NULL AND d.close_time IS NULL))");
        }
    } else if let Some(meal) = params.meal {
        // Món có giờ mở/đóng cửa thì lọc theo giao khoảng giờ; món chưa có giờ thì fallback meal_times (tận dụng GIN index).
        qb.push(" AND ((d.open_time IS NOT NULL AND d.close_time IS NOT NULL AND ");
        match meal {
            MealTime::Morning => {
                qb.push(
                    "((d.open_time < d.close_time AND d.open_time < 660 AND d.close_time > 300) \
                      OR (d.open_time > d.close_time AND (d.open_time < 660 OR d.close_time > 300)))",
                );
            }
            MealTime::Noon => {
                qb.push(
                    "((d.open_time < d.close_time AND d.open_time < 960 AND d.close_time > 660) \
                      OR (d.open_time > d.close_time AND (d.open_time < 960 OR d.close_time > 660)))",
                );
            }
            MealTime::Evening => {
                qb.push(
                    "((d.open_time < d.close_time AND d.open_time < 1320 AND d.close_time > 960) \
                      OR (d.open_time > d.close_time AND (d.open_time < 1320 OR d.close_time > 960)))",
                );
            }
            MealTime::Late => {
                qb.push("(d.open_time > d.close_time OR d.open_time < 300 OR d.close_time > 1320)");
            }
        }
        qb.push(") OR (d.open_time IS NULL AND d.close_time IS NULL AND d.meal_times @> ARRAY[");
        qb.push_bind(meal.as_str());
        qb.push("]::TEXT[]))");
    }

    if params.no_seafood {
        qb.push(" AND d.has_seafood = false");
    }
    if params.no_spicy {
        qb.push(" AND d.is_spicy = false");
    }
    if params.vegetarian {
        qb.push(" AND d.is_vegetarian = true");
    }
}

fn push_weight_expr(qb: &mut QueryBuilder<'_, Postgres>, params: &SpinParams) {
    qb.push("(CASE WHEN d.id = ANY(");
    qb.push_bind(params.skipped.clone());
    qb.push("::UUID[]) THEN 0.1::FLOAT8 ELSE 1.0::FLOAT8 END) * (CASE WHEN ");
    qb.push_bind(params.rain);
    qb.push(" AND d.is_soup THEN 3.0::FLOAT8 ELSE 1.0::FLOAT8 END)");
}

fn push_dish_select_cols(qb: &mut QueryBuilder<'_, Postgres>) {
    qb.push(
        "d.id, d.name, d.kind, d.price_min, d.price_max, d.meal_times, \
         COALESCE((SELECT array_agg(t.slug ORDER BY array_position(ARRAY['hen-ho', 'an-vat', 'cong-vien', 'an-no']::TEXT[], t.slug) NULLS LAST, t.slug) \
                   FROM dish_tags dt JOIN tags t ON t.id = dt.tag_id \
                   WHERE dt.dish_id = d.id), ARRAY[]::TEXT[]) AS tags, \
         d.has_seafood, d.is_spicy, d.is_vegetarian, d.is_soup, \
         d.image_url, d.maps_url, d.open_time, d.close_time, d.created_at, d.updated_at",
    );
}

async fn pick_single_dish(
    pool: &PgPool,
    kind: DishKind,
    params: &SpinParams,
    user_id: Option<Uuid>,
    min_price: Option<i64>,
    max_price: Option<i64>,
    exclude_id: Option<Uuid>,
) -> Result<Option<Dish>, AppError> {
    let mut qb = QueryBuilder::new("WITH picked AS (SELECT d.id FROM dishes d WHERE ");
    push_common_filters(&mut qb, params, user_id);
    qb.push(" AND d.kind = ");
    qb.push_bind(kind.as_str());

    if let Some(min_val) = min_price {
        qb.push(" AND d.price_max::BIGINT >= ");
        qb.push_bind(min_val);
    }
    if let Some(max_val) = max_price {
        qb.push(" AND d.price_min::BIGINT <= ");
        qb.push_bind(max_val);
    }
    if let Some(excluded) = exclude_id {
        qb.push(" AND d.id <> ");
        qb.push_bind(excluded);
    }

    // Clamp (1.0 - random()) tối thiểu 1e-12 để tránh ln(0) khi random() trả về đúng 1.0.
    qb.push(" ORDER BY -ln(GREATEST(1.0 - random(), 1e-12)) / (");
    push_weight_expr(&mut qb, params);
    qb.push(") LIMIT 1) SELECT ");
    push_dish_select_cols(&mut qb);
    qb.push(" FROM picked p JOIN dishes d ON d.id = p.id");

    let row = qb.build_query_as::<DishRow>().fetch_optional(pool).await?;
    row.map(DishRow::into_dish).transpose()
}

async fn pick_combo_pair(
    pool: &PgPool,
    params: &SpinParams,
    user_id: Option<Uuid>,
) -> Result<Option<(Dish, Dish)>, AppError> {
    let mut qb = QueryBuilder::new(
        "WITH eligible AS (SELECT d.id, d.kind, d.price_min, d.price_max, ",
    );
    push_weight_expr(&mut qb, params);
    qb.push(" AS weight FROM dishes d WHERE ");
    push_common_filters(&mut qb, params, user_id);

    // Pre-prune: vì món còn lại luôn có price_min > 0, món nào tự vượt max thì không thể ghép cặp.
    if let Some(max_val) = params.max {
        qb.push(" AND d.price_min::BIGINT < ");
        qb.push_bind(max_val);
    }

    qb.push(
        "), picked_pair AS (\
         SELECT f.id AS food_id, dr.id AS drink_id \
         FROM eligible f \
         CROSS JOIN eligible dr \
         WHERE f.kind = 'food' AND dr.kind = 'drink'",
    );

    if let Some(min_val) = params.min {
        qb.push(" AND (f.price_max::BIGINT + dr.price_max::BIGINT) >= ");
        qb.push_bind(min_val);
    }
    if let Some(max_val) = params.max {
        qb.push(" AND (f.price_min::BIGINT + dr.price_min::BIGINT) <= ");
        qb.push_bind(max_val);
    }

    qb.push(
        " ORDER BY -ln(GREATEST(1.0 - random(), 1e-12)) / (f.weight * dr.weight) \
          LIMIT 1) \
          SELECT ",
    );
    push_dish_select_cols(&mut qb);
    qb.push(" FROM picked_pair pp JOIN dishes d ON d.id IN (pp.food_id, pp.drink_id)");

    let rows = qb.build_query_as::<DishRow>().fetch_all(pool).await?;
    if rows.is_empty() {
        return Ok(None);
    }

    let mut food = None;
    let mut drink = None;
    for row in rows {
        let dish = row.into_dish()?;
        match dish.kind {
            DishKind::Food => food = Some(dish),
            DishKind::Drink => drink = Some(dish),
        }
    }

    match (food, drink) {
        (Some(f), Some(dr)) => Ok(Some((f, dr))),
        _ => {
            tracing::error!("Truy vấn combo không trả đủ 1 món ăn và 1 đồ uống");
            Err(AppError::Internal)
        }
    }
}

async fn fetch_eligible_dish_by_id(
    pool: &PgPool,
    id: Uuid,
    kind: DishKind,
    params: &SpinParams,
    user_id: Option<Uuid>,
    min_price: Option<i64>,
    max_price: Option<i64>,
) -> Result<Option<Dish>, AppError> {
    let mut qb = QueryBuilder::new("SELECT ");
    push_dish_select_cols(&mut qb);
    qb.push(" FROM dishes d WHERE d.id = ");
    qb.push_bind(id);
    qb.push(" AND d.kind = ");
    qb.push_bind(kind.as_str());
    qb.push(" AND ");
    push_common_filters(&mut qb, params, user_id);

    if let Some(min_val) = min_price {
        qb.push(" AND d.price_max::BIGINT >= ");
        qb.push_bind(min_val);
    }
    if let Some(max_val) = max_price {
        qb.push(" AND d.price_min::BIGINT <= ");
        qb.push_bind(max_val);
    }

    let row = qb.build_query_as::<DishRow>().fetch_optional(pool).await?;
    row.map(DishRow::into_dish).transpose()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn query(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs
            .iter()
            .map(|(k, v)| ((*k).to_string(), (*v).to_string()))
            .collect()
    }

    #[test]
    fn parse_defaults_to_combo_with_no_filters() {
        let params = SpinParams::from_query_map(&query(&[])).unwrap();
        assert_eq!(params.mode, SpinMode::Combo);
        assert!(params.tags.is_empty());
        assert_eq!(params.min, None);
        assert_eq!(params.max, None);
        assert_eq!(params.meal, None);
        assert!(!params.rain);
        assert!(!params.no_seafood);
        assert!(!params.no_spicy);
        assert!(!params.vegetarian);
        assert!(params.skipped.is_empty());
        assert_eq!(params.reroll, None);
    }

    #[test]
    fn parse_treats_empty_optional_values_as_none() {
        let params = SpinParams::from_query_map(&query(&[
            ("mode", ""),
            ("tag", "  "),
            ("min", ""),
            ("max", ""),
            ("meal", ""),
            ("skipped", " , "),
            ("reroll", ""),
        ]))
        .unwrap();
        assert_eq!(params.mode, SpinMode::Combo);
        assert!(params.tags.is_empty());
        assert_eq!(params.min, None);
        assert_eq!(params.max, None);
        assert_eq!(params.meal, None);
        assert!(params.skipped.is_empty());
        assert_eq!(params.reroll, None);
    }

    #[test]
    fn parse_now_min_and_open_at_minute_checks() {
        assert_eq!(
            SpinParams::from_query_map(&query(&[("now_min", "0")])).unwrap().now_min,
            Some(0)
        );
        assert_eq!(
            SpinParams::from_query_map(&query(&[("now_min", "1138")])).unwrap().now_min,
            Some(1138)
        );
        assert_eq!(
            SpinParams::from_query_map(&query(&[("now_min", "1439")])).unwrap().now_min,
            Some(1439)
        );
        assert!(SpinParams::from_query_map(&query(&[("now_min", "-1")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("now_min", "1440")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("now_min", "abc")])).is_err());

        // 06:00 (360) -> 17:00 (1020)
        assert!(!is_open_at_minute(360, 1020, 359));
        assert!(is_open_at_minute(360, 1020, 360));
        assert!(is_open_at_minute(360, 1020, 1019));
        assert!(!is_open_at_minute(360, 1020, 1020));
        assert!(!is_open_at_minute(360, 1020, 1138)); // 18:58

        // Qua đêm: 18:00 (1080) -> 02:00 (120)
        assert!(!is_open_at_minute(1080, 120, 1079));
        assert!(is_open_at_minute(1080, 120, 1138)); // 18:58
        assert!(is_open_at_minute(1080, 120, 90)); // 01:30
        assert!(!is_open_at_minute(1080, 120, 120)); // 02:00
    }

    #[test]
    fn parse_supports_multiple_tags_and_legacy_single_tag() {
        let multi = SpinParams::from_query_map(&query(&[("tags", "hen-ho, an-vat, hen-ho")])).unwrap();
        assert_eq!(multi.tags, vec!["hen-ho", "an-vat"]);

        let legacy = SpinParams::from_query_map(&query(&[("tag", "an-no")])).unwrap();
        assert_eq!(legacy.tags, vec!["an-no"]);

        assert!(SpinParams::from_query_map(&query(&[("tags", "hen-ho,khac")])).is_err());
    }

    #[test]
    fn parse_rejects_invalid_mode_tag_meal_price_and_bool() {
        assert!(SpinParams::from_query_map(&query(&[("mode", "snack")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("tag", "khac")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("meal", "midnight")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("min", "-1")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("max", "0")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("min", "abc")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("min", "50000"), ("max", "30000")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("rain", "yes")])).is_err());
    }

    #[test]
    fn parse_deduplicates_skipped_and_enforces_limit_100() {
        let id1 = Uuid::new_v4();
        let id2 = Uuid::new_v4();
        let raw = format!("{id1}, {id2}, {id1}");
        let params = SpinParams::from_query_map(&query(&[("skipped", &raw)])).unwrap();
        assert_eq!(params.skipped, vec![id1, id2]);

        let exactly_100 = (0..100)
            .map(|_| Uuid::new_v4().to_string())
            .collect::<Vec<_>>()
            .join(",");
        assert!(SpinParams::from_query_map(&query(&[("skipped", &exactly_100)])).is_ok());

        let over_100 = (0..101)
            .map(|_| Uuid::new_v4().to_string())
            .collect::<Vec<_>>()
            .join(",");
        assert!(SpinParams::from_query_map(&query(&[("skipped", &over_100)])).is_err());

        assert!(SpinParams::from_query_map(&query(&[("skipped", "not-a-uuid")])).is_err());
    }

    #[test]
    fn parse_validates_reroll_combinations() {
        let f = Uuid::new_v4().to_string();
        let d = Uuid::new_v4().to_string();

        assert!(SpinParams::from_query_map(&query(&[
            ("mode", "food"),
            ("reroll", "drink"),
            ("current_drink", &d),
        ]))
        .is_err());

        assert!(SpinParams::from_query_map(&query(&[
            ("mode", "drink"),
            ("reroll", "food"),
            ("current_food", &f),
        ]))
        .is_err());

        assert!(SpinParams::from_query_map(&query(&[("mode", "food"), ("reroll", "food")])).is_err());
        assert!(SpinParams::from_query_map(&query(&[("mode", "drink"), ("reroll", "drink")])).is_err());

        assert!(SpinParams::from_query_map(&query(&[
            ("mode", "combo"),
            ("reroll", "food"),
            ("current_food", &f),
        ]))
        .is_err());

        assert!(SpinParams::from_query_map(&query(&[
            ("mode", "combo"),
            ("reroll", "drink"),
            ("current_drink", &d),
        ]))
        .is_err());

        assert!(SpinParams::from_query_map(&query(&[
            ("mode", "combo"),
            ("reroll", "food"),
            ("current_food", &f),
            ("current_drink", &d),
        ]))
        .is_ok());
    }

    #[test]
    fn compute_weight_matches_spec_rules() {
        assert!((compute_weight(false, false, false) - 1.0).abs() < f64::EPSILON);
        assert!((compute_weight(true, false, false) - 0.1).abs() < f64::EPSILON);
        assert!((compute_weight(false, true, true) - 3.0).abs() < f64::EPSILON);
        assert!((compute_weight(true, true, true) - 0.3).abs() < 1e-12);
        assert!((compute_weight(false, true, false) - 1.0).abs() < f64::EPSILON);
    }

    #[test]
    fn remaining_budget_for_combo_reroll_handles_overlap_and_tight_limits() {
        assert_eq!(
            remaining_budget_for_combo_reroll(Some(60_000), Some(100_000), 20_000, 35_000),
            (Some(25_000), Some(80_000))
        );
        assert_eq!(
            remaining_budget_for_combo_reroll(None, Some(40_000), 45_000, 50_000),
            (None, Some(-5_000))
        );
    }
}
