use axum::extract::{Multipart, State};
use axum::http::StatusCode;
use axum::Json;
use serde::Serialize;
use uuid::Uuid;

use crate::error::AppError;
use crate::rate_limit::ClientIp;
use crate::routes::AppState;
use crate::validation::{detect_image_magic, MAX_IMAGE_BYTES};

#[derive(Debug, Serialize)]
pub struct UploadImageResponse {
    pub image_url: String,
}

pub async fn upload_image(
    State(state): State<AppState>,
    ClientIp(client_ip): ClientIp,
    mut multipart: Multipart,
) -> Result<(StatusCode, Json<UploadImageResponse>), AppError> {
    state.upload_limiter.check(client_ip)?;

    let mut image_bytes: Option<Vec<u8>> = None;

    while let Some(mut field) = multipart.next_field().await.map_err(|err| {
        if err.status() == StatusCode::PAYLOAD_TOO_LARGE {
            AppError::payload_too_large("Ảnh vượt quá dung lượng tối đa 20 MB.")
        } else {
            AppError::bad_request("Dữ liệu tải ảnh không hợp lệ.")
        }
    })? {
        if field.name() != Some("file") && image_bytes.is_some() {
            continue;
        }

        let mut buffer = Vec::new();
        while let Some(chunk) = field.chunk().await.map_err(|err| {
            if err.status() == StatusCode::PAYLOAD_TOO_LARGE {
                AppError::payload_too_large("Ảnh vượt quá dung lượng tối đa 20 MB.")
            } else {
                AppError::bad_request("Không đọc được nội dung file ảnh.")
            }
        })? {
            if buffer.len().saturating_add(chunk.len()) > MAX_IMAGE_BYTES {
                return Err(AppError::payload_too_large(
                    "Ảnh vượt quá dung lượng tối đa 20 MB.",
                ));
            }
            buffer.extend_from_slice(&chunk);
        }

        if !buffer.is_empty() {
            image_bytes = Some(buffer);
            break;
        }
    }

    let Some(bytes) = image_bytes else {
        return Err(AppError::bad_request("Vui lòng chọn một file ảnh để tải lên."));
    };

    let Some(detected) = detect_image_magic(&bytes) else {
        return Err(AppError::bad_request(
            "Chỉ chấp nhận ảnh thật định dạng JPG, PNG hoặc WebP.",
        ));
    };

    let filename = format!("{}.{}", Uuid::new_v4(), detected.ext);
    let base_url = state.storage.supabase_url.trim_end_matches('/');
    let bucket = &state.storage.supabase_bucket;
    let upload_url = format!("{base_url}/storage/v1/object/{bucket}/{filename}");

    let response = state
        .http_client
        .post(&upload_url)
        .header("apikey", &state.storage.supabase_secret_key)
        .header(
            "Authorization",
            format!("Bearer {}", state.storage.supabase_secret_key),
        )
        .header("Content-Type", detected.content_type)
        .header("x-upsert", "false")
        .body(bytes)
        .send()
        .await
        .map_err(|err| {
            tracing::error!(error = ?err, "Lỗi mạng khi upload ảnh lên Supabase Storage");
            AppError::Internal
        })?;

    if !response.status().is_success() {
        let status = response.status();
        tracing::error!(%status, "Supabase Storage từ chối upload ảnh");
        return Err(AppError::Internal);
    }

    let public_url = format!("{base_url}/storage/v1/object/public/{bucket}/{filename}");
    Ok((
        StatusCode::CREATED,
        Json(UploadImageResponse {
            image_url: public_url,
        }),
    ))
}
