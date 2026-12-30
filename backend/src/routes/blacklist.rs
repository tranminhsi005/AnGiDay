use std::collections::HashMap;

use axum::extract::rejection::QueryRejection;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::Json;
use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::auth::{require_csrf_header, AuthenticatedUser};
use crate::error::AppError;
use crate::models::{Dish, DishRow};
use crate::rate_limit::ClientIp;
use crate::routes::dishes::{escape_ilike, parse_dish_id, ListDishesParams, SELECT_DISH_COLS};
use crate::routes::AppState;

#[derive(Debug, Serialize)]
pub struct BlacklistedDish {
    #[serde(flatten)]
    pub dish: Dish,
    pub blacklisted_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct BlacklistListResponse {
    pub items: Vec<BlacklistedDish>,
    pub page: i64,
    pub limit: i64,
    pub total: i64,
    pub total_pages: i64,
}

#[derive(Debug, sqlx::FromRow)]
struct BlacklistedDishRow {
    #[sqlx(flatten)]
    dish: DishRow,
    blacklisted_at: DateTime<Utc>,
}

fn push_blacklist_filters(
    qb: &mut QueryBuilder<'_, Postgres>,
    user_id: Uuid,
    params: &ListDishesParams,
) {
    qb.push("ub.user_id = ");
    qb.push_bind(user_id);
    qb.push(" AND d.deleted_at IS NULL");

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

pub async fn list_blacklist(
    State(state): State<AppState>,
    AuthenticatedUser(user): AuthenticatedUser,
    raw: Result<Query<HashMap<String, String>>, QueryRejection>,
) -> Result<Json<BlacklistListResponse>, AppError> {
    let Query(query_map) =
        raw.map_err(|_| AppError::bad_request("Tham số truy vấn không hợp lệ."))?;
    let params = ListDishesParams::from_query_map(&query_map)?;

    let mut count_qb = QueryBuilder::new(
        "SELECT COUNT(*)::BIGINT \
         FROM user_blacklisted_dishes ub \
         JOIN dishes d ON d.id = ub.dish_id \
         WHERE ",
    );
    push_blacklist_filters(&mut count_qb, user.id, &params);
    let (total,): (i64,) = count_qb.build_query_as().fetch_one(&state.pool).await?;

    let total_pages = if total == 0 {
        0
    } else {
        (total + params.limit - 1) / params.limit
    };
    let offset = params.page.saturating_sub(1).saturating_mul(params.limit);

    let mut list_qb = QueryBuilder::new(format!(
        "SELECT {SELECT_DISH_COLS}, ub.created_at AS blacklisted_at \
         FROM user_blacklisted_dishes ub \
         JOIN dishes d ON d.id = ub.dish_id \
         WHERE "
    ));
    push_blacklist_filters(&mut list_qb, user.id, &params);
    list_qb.push(" ORDER BY ub.created_at DESC, d.id DESC LIMIT ");
    list_qb.push_bind(params.limit);
    list_qb.push(" OFFSET ");
    list_qb.push_bind(offset);

    let rows = list_qb
        .build_query_as::<BlacklistedDishRow>()
        .fetch_all(&state.pool)
        .await?;

    let mut items = Vec::with_capacity(rows.len());
    for row in rows {
        items.push(BlacklistedDish {
            dish: row.dish.into_dish()?,
            blacklisted_at: row.blacklisted_at,
        });
    }

    Ok(Json(BlacklistListResponse {
        items,
        page: params.page,
        limit: params.limit,
        total,
        total_pages,
    }))
}

pub async fn restore_dish(
    State(state): State<AppState>,
    ClientIp(client_ip): ClientIp,
    headers: HeaderMap,
    AuthenticatedUser(user): AuthenticatedUser,
    Path(raw_id): Path<String>,
) -> Result<StatusCode, AppError> {
    require_csrf_header(&headers)?;
    state.write_limiter.check(client_ip)?;

    let dish_id = parse_dish_id(&raw_id)?;
    let affected = sqlx::query(
        "DELETE FROM user_blacklisted_dishes WHERE user_id = $1 AND dish_id = $2",
    )
    .bind(user.id)
    .bind(dish_id)
    .execute(&state.pool)
    .await?
    .rows_affected();

    if affected == 0 {
        return Err(AppError::not_found(
            "Món này không có trong danh sách Blacklist của bạn.",
        ));
    }

    Ok(StatusCode::NO_CONTENT)
}
