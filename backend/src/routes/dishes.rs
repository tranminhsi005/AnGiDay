use std::collections::HashMap;

use axum::extract::rejection::{JsonRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::Json;
use serde::Serialize;
use sqlx::{PgPool, Postgres, QueryBuilder};
use uuid::Uuid;

use crate::auth::{require_csrf_header, AuthenticatedUser, OptionalUser};
use crate::error::AppError;
use crate::models::{Dish, DishKind, DishRow, VALID_TAG_SLUGS};
use crate::rate_limit::ClientIp;
use crate::routes::AppState;
use crate::validation::{validate_dish_payload, DishPayload};

const DEFAULT_PAGE: i64 = 1;
const DEFAULT_LIMIT: i64 = 10;
const MAX_LIMIT: i64 = 100;

pub(crate) const SELECT_DISH_COLS: &str =
    "d.id, d.name, d.kind, d.price_min, d.price_max, d.meal_times, \
     COALESCE((SELECT array_agg(t.slug ORDER BY array_position(ARRAY['hen-ho', 'an-vat', 'cong-vien', 'an-no']::TEXT[], t.slug) NULLS LAST, t.slug) \
               FROM dish_tags dt JOIN tags t ON t.id = dt.tag_id \
               WHERE dt.dish_id = d.id), ARRAY[]::TEXT[]) AS tags, \
     d.has_seafood, d.is_spicy, d.is_vegetarian, d.is_soup, \
     d.image_url, d.maps_url, d.open_time, d.close_time, d.created_at, d.updated_at";

#[derive(Debug, Serialize)]
pub struct DishListResponse {
    pub items: Vec<Dish>,
    pub page: i64,
    pub limit: i64,
    pub total: i64,
    pub total_pages: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ListDishesParams {
    pub(crate) q: Option<String>,
    pub(crate) kind: Option<DishKind>,
    pub(crate) tags: Vec<String>,
    pub(crate) page: i64,
    pub(crate) limit: i64,
}

pub(crate) fn parse_tags_param(map: &HashMap<String, String>) -> Result<Vec<String>, AppError> {
    let mut tags = Vec::new();
    for key in ["tags", "tag"] {
        let Some(raw) = map.get(key) else {
            continue;
        };
        for part in raw.split(',') {
            let slug = part.trim();
            if slug.is_empty() {
                continue;
            }
            if !VALID_TAG_SLUGS.contains(&slug) {
                return Err(AppError::bad_request("Dịp lọc không hợp lệ."));
            }
            if !tags.iter().any(|existing: &String| existing == slug) {
                tags.push(slug.to_string());
            }
        }
    }
    Ok(tags)
}

impl ListDishesParams {
    pub(crate) fn from_query_map(map: &HashMap<String, String>) -> Result<Self, AppError> {
        let q = map
            .get("q")
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(|s| s.chars().take(100).collect::<String>());

        let kind = match map.get("kind").map(|s| s.trim()).filter(|s| !s.is_empty()) {
            None => None,
            Some(raw) => Some(
                DishKind::parse(raw)
                    .ok_or_else(|| AppError::bad_request("Loại món không hợp lệ (food, drink)."))?,
            ),
        };

        let tags = parse_tags_param(map)?;

        let page = match map.get("page").map(|s| s.trim()).filter(|s| !s.is_empty()) {
            None => DEFAULT_PAGE,
            Some(raw) => {
                let p = raw
                    .parse::<i64>()
                    .map_err(|_| AppError::bad_request("Số trang phải là số nguyên dương."))?;
                if p < 1 {
                    return Err(AppError::bad_request("Số trang phải >= 1."));
                }
                p
            }
        };

        let limit = match map.get("limit").map(|s| s.trim()).filter(|s| !s.is_empty()) {
            None => DEFAULT_LIMIT,
            Some(raw) => {
                let l = raw
                    .parse::<i64>()
                    .map_err(|_| AppError::bad_request("Kích thước trang phải là số nguyên."))?;
                if !(1..=MAX_LIMIT).contains(&l) {
                    return Err(AppError::bad_request(
                        "Kích thước trang phải từ 1 đến 100.",
                    ));
                }
                l
            }
        };

        Ok(Self {
            q,
            kind,
            tags,
            page,
            limit,
        })
    }
}

pub(crate) fn escape_ilike(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '\\' | '%' | '_' => {
                out.push('\\');
                out.push(ch);
            }
            _ => out.push(ch),
        }
    }
    out
}

fn push_list_filters(
    qb: &mut QueryBuilder<'_, Postgres>,
    params: &ListDishesParams,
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

    if let Some(q) = &params.q {
        let pattern = format!("%{}%", escape_ilike(q));
        qb.push(" AND d.name ILIKE ");
        qb.push_bind(pattern);
        qb.push(" ESCAPE '\\'");
    }

    if let Some(kind) = params.kind {
        qb.push(" AND d.kind = ");
        qb.push_bind(kind.as_str());
    }

    if !params.tags.is_empty() {
        qb.push(
            " AND EXISTS (SELECT 1 FROM dish_tags dt JOIN tags t ON t.id = dt.tag_id \
              WHERE dt.dish_id = d.id AND t.slug = ANY(",
        );
        qb.push_bind(params.tags.clone());
        qb.push("::TEXT[]))");
    }
}

pub(crate) fn parse_dish_id(raw: &str) -> Result<Uuid, AppError> {
    Uuid::parse_str(raw).map_err(|_| AppError::bad_request("ID món không phải UUID hợp lệ."))
}

pub async fn list_dishes(
    State(state): State<AppState>,
    OptionalUser(user): OptionalUser,
    raw: Result<Query<HashMap<String, String>>, QueryRejection>,
) -> Result<Json<DishListResponse>, AppError> {
    let Query(query_map) =
        raw.map_err(|_| AppError::bad_request("Tham số truy vấn không hợp lệ."))?;
    let params = ListDishesParams::from_query_map(&query_map)?;
    let user_id = user.map(|u| u.id);

    let mut count_qb = QueryBuilder::new("SELECT COUNT(*)::BIGINT FROM dishes d WHERE ");
    push_list_filters(&mut count_qb, &params, user_id);
    let (total,): (i64,) = count_qb.build_query_as().fetch_one(&state.pool).await?;

    let total_pages = if total == 0 {
        0
    } else {
        (total + params.limit - 1) / params.limit
    };
    let offset = params.page.saturating_sub(1).saturating_mul(params.limit);

    let mut list_qb = QueryBuilder::new(format!("SELECT {SELECT_DISH_COLS} FROM dishes d WHERE "));
    push_list_filters(&mut list_qb, &params, user_id);
    list_qb.push(" ORDER BY d.created_at DESC, d.id DESC LIMIT ");
    list_qb.push_bind(params.limit);
    list_qb.push(" OFFSET ");
    list_qb.push_bind(offset);

    let rows = list_qb
        .build_query_as::<DishRow>()
        .fetch_all(&state.pool)
        .await?;
    let mut items = Vec::with_capacity(rows.len());
    for row in rows {
        items.push(row.into_dish()?);
    }

    Ok(Json(DishListResponse {
        items,
        page: params.page,
        limit: params.limit,
        total,
        total_pages,
    }))
}

pub async fn get_dish(
    State(state): State<AppState>,
    Path(raw_id): Path<String>,
) -> Result<Json<Dish>, AppError> {
    let id = parse_dish_id(&raw_id)?;
    let dish = fetch_active_dish(&state.pool, id)
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy món ăn."))?;
    Ok(Json(dish))
}

pub async fn create_dish(
    State(state): State<AppState>,
    ClientIp(client_ip): ClientIp,
    raw: Result<Json<DishPayload>, JsonRejection>,
) -> Result<(StatusCode, Json<Dish>), AppError> {
    state.write_limiter.check(client_ip)?;

    let Json(payload) = raw.map_err(|_| AppError::bad_request("Dữ liệu JSON không hợp lệ."))?;
    let dish = validate_dish_payload(
        payload,
        &state.storage.supabase_url,
        &state.storage.supabase_bucket,
    )?;

    let mut tx = state.pool.begin().await?;
    let meal_times: Vec<&str> = dish.meal_times.iter().map(|m| m.as_str()).collect();

    let (id,): (Uuid,) = sqlx::query_as(
        "INSERT INTO dishes (name, kind, price_min, price_max, meal_times, \
         has_seafood, is_spicy, is_vegetarian, is_soup, image_url, maps_url, open_time, close_time) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) \
         RETURNING id",
    )
    .bind(&dish.name)
    .bind(dish.kind.as_str())
    .bind(dish.price_min)
    .bind(dish.price_max)
    .bind(meal_times)
    .bind(dish.has_seafood)
    .bind(dish.is_spicy)
    .bind(dish.is_vegetarian)
    .bind(dish.is_soup)
    .bind(dish.image_url.as_deref())
    .bind(dish.maps_url.as_deref())
    .bind(dish.open_time)
    .bind(dish.close_time)
    .fetch_one(&mut *tx)
    .await?;

    insert_dish_tags(&mut tx, id, &dish.tags).await?;
    let created = fetch_active_dish_tx(&mut tx, id)
        .await?
        .ok_or(AppError::Internal)?;
    tx.commit().await?;

    Ok((StatusCode::CREATED, Json(created)))
}

pub async fn update_dish(
    State(state): State<AppState>,
    ClientIp(client_ip): ClientIp,
    Path(raw_id): Path<String>,
    raw: Result<Json<DishPayload>, JsonRejection>,
) -> Result<Json<Dish>, AppError> {
    state.write_limiter.check(client_ip)?;

    let id = parse_dish_id(&raw_id)?;
    let Json(payload) = raw.map_err(|_| AppError::bad_request("Dữ liệu JSON không hợp lệ."))?;
    let dish = validate_dish_payload(
        payload,
        &state.storage.supabase_url,
        &state.storage.supabase_bucket,
    )?;

    let mut tx = state.pool.begin().await?;
    let meal_times: Vec<&str> = dish.meal_times.iter().map(|m| m.as_str()).collect();

    let updated_rows = sqlx::query(
        "UPDATE dishes SET name = $1, kind = $2, price_min = $3, price_max = $4, \
         meal_times = $5, has_seafood = $6, is_spicy = $7, is_vegetarian = $8, \
         is_soup = $9, image_url = $10, maps_url = $11, open_time = $12, close_time = $13 \
         WHERE id = $14 AND deleted_at IS NULL",
    )
    .bind(&dish.name)
    .bind(dish.kind.as_str())
    .bind(dish.price_min)
    .bind(dish.price_max)
    .bind(meal_times)
    .bind(dish.has_seafood)
    .bind(dish.is_spicy)
    .bind(dish.is_vegetarian)
    .bind(dish.is_soup)
    .bind(dish.image_url.as_deref())
    .bind(dish.maps_url.as_deref())
    .bind(dish.open_time)
    .bind(dish.close_time)
    .bind(id)
    .execute(&mut *tx)
    .await?
    .rows_affected();

    if updated_rows == 0 {
        return Err(AppError::not_found("Không tìm thấy món ăn để cập nhật."));
    }

    sqlx::query("DELETE FROM dish_tags WHERE dish_id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    insert_dish_tags(&mut tx, id, &dish.tags).await?;

    let updated = fetch_active_dish_tx(&mut tx, id)
        .await?
        .ok_or(AppError::Internal)?;
    tx.commit().await?;

    Ok(Json(updated))
}

pub async fn delete_dish(
    State(state): State<AppState>,
    ClientIp(client_ip): ClientIp,
    headers: HeaderMap,
    AuthenticatedUser(user): AuthenticatedUser,
    Path(raw_id): Path<String>,
) -> Result<StatusCode, AppError> {
    require_csrf_header(&headers)?;
    state.write_limiter.check(client_ip)?;

    let id = parse_dish_id(&raw_id)?;
    let exists: Option<(Uuid,)> =
        sqlx::query_as("SELECT id FROM dishes WHERE id = $1 AND deleted_at IS NULL")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?;

    if exists.is_none() {
        return Err(AppError::not_found("Không tìm thấy món ăn để đưa vào Blacklist."));
    }

    sqlx::query(
        "INSERT INTO user_blacklisted_dishes (user_id, dish_id) \
         VALUES ($1, $2) \
         ON CONFLICT (user_id, dish_id) DO NOTHING",
    )
    .bind(user.id)
    .bind(id)
    .execute(&state.pool)
    .await?;

    Ok(StatusCode::NO_CONTENT)
}

async fn insert_dish_tags(
    tx: &mut sqlx::Transaction<'_, Postgres>,
    dish_id: Uuid,
    slugs: &[String],
) -> Result<(), AppError> {
    sqlx::query(
        "INSERT INTO dish_tags (dish_id, tag_id) \
         SELECT $1, id FROM tags WHERE slug = ANY($2::TEXT[]) \
         ON CONFLICT (dish_id, tag_id) DO NOTHING",
    )
    .bind(dish_id)
    .bind(slugs)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

async fn fetch_active_dish(pool: &PgPool, id: Uuid) -> Result<Option<Dish>, AppError> {
    let sql = format!("SELECT {SELECT_DISH_COLS} FROM dishes d WHERE d.id = $1 AND d.deleted_at IS NULL");
    let row = sqlx::query_as::<_, DishRow>(&sql)
        .bind(id)
        .fetch_optional(pool)
        .await?;
    row.map(DishRow::into_dish).transpose()
}

async fn fetch_active_dish_tx(
    tx: &mut sqlx::Transaction<'_, Postgres>,
    id: Uuid,
) -> Result<Option<Dish>, AppError> {
    let sql = format!("SELECT {SELECT_DISH_COLS} FROM dishes d WHERE d.id = $1 AND d.deleted_at IS NULL");
    let row = sqlx::query_as::<_, DishRow>(&sql)
        .bind(id)
        .fetch_optional(&mut **tx)
        .await?;
    row.map(DishRow::into_dish).transpose()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escape_ilike_escapes_wildcards_and_backslash() {
        assert_eq!(escape_ilike("50%_bò\\"), "50\\%\\_bò\\\\");
    }

    #[test]
    fn list_params_validates_bounds() {
        let map = HashMap::from([
            ("q".into(), " phở ".into()),
            ("kind".into(), "food".into()),
            ("tags".into(), "hen-ho, an-vat, hen-ho".into()),
            ("page".into(), "2".into()),
            ("limit".into(), "10".into()),
        ]);
        let params = ListDishesParams::from_query_map(&map).unwrap();
        assert_eq!(params.q.as_deref(), Some("phở"));
        assert_eq!(params.kind, Some(DishKind::Food));
        assert_eq!(params.tags, vec!["hen-ho", "an-vat"]);
        assert_eq!(params.page, 2);
        assert_eq!(params.limit, 10);

        let compat = ListDishesParams::from_query_map(&HashMap::from([
            ("tag".into(), "an-no".into()),
        ]))
        .unwrap();
        assert_eq!(compat.tags, vec!["an-no"]);

        assert!(
            ListDishesParams::from_query_map(&HashMap::from([("tags".into(), " , ".into())]))
                .unwrap()
                .tags
                .is_empty()
        );
        assert!(ListDishesParams::from_query_map(&HashMap::from([("page".into(), "0".into())])).is_err());
        assert!(ListDishesParams::from_query_map(&HashMap::from([("limit".into(), "101".into())])).is_err());
        assert!(ListDishesParams::from_query_map(&HashMap::from([("kind".into(), "other".into())])).is_err());
        assert!(ListDishesParams::from_query_map(&HashMap::from([("tag".into(), "bad".into())])).is_err());
        assert!(ListDishesParams::from_query_map(&HashMap::from([("tags".into(), "hen-ho,bad".into())])).is_err());
    }
}
