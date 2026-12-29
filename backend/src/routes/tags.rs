use axum::extract::State;
use axum::Json;

use crate::error::AppError;
use crate::models::Tag;
use crate::routes::AppState;

pub async fn list_tags(State(state): State<AppState>) -> Result<Json<Vec<Tag>>, AppError> {
    let tags = sqlx::query_as::<_, Tag>(
        "SELECT id, slug, name \
         FROM tags \
         ORDER BY array_position(ARRAY['hen-ho', 'an-vat', 'cong-vien', 'an-no']::TEXT[], slug) NULLS LAST, \
                  name ASC",
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(tags))
}
