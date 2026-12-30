use axum::extract::rejection::JsonRejection;
use axum::extract::State;
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::IntoResponse;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::{
    build_clear_session_cookie, build_session_cookie, extract_cookie, generate_hex_token,
    generate_otp_code, hash_otp, normalize_gmail, require_csrf_header, sha256_hex,
    validate_otp_format, verify_otp_hash, AuthUser, OptionalUser, OTP_COOLDOWN_SECONDS,
    OTP_MAX_ATTEMPTS, OTP_MAX_PER_15M, OTP_TTL_SECONDS, SESSION_COOKIE_NAME, SESSION_TTL_SECONDS,
};
use crate::email;
use crate::error::AppError;
use crate::rate_limit::ClientIp;
use crate::routes::AppState;

#[derive(Debug, Deserialize)]
pub struct RequestOtpBody {
    pub email: String,
}

#[derive(Debug, Serialize)]
pub struct RequestOtpResponse {
    pub email: String,
    pub expires_in_seconds: i64,
    pub cooldown_seconds: i64,
}

#[derive(Debug, Deserialize)]
pub struct VerifyOtpBody {
    pub email: String,
    pub code: String,
}

#[derive(Debug, Serialize)]
pub struct AuthMeResponse {
    pub user: Option<AuthUser>,
}

pub async fn me(OptionalUser(user): OptionalUser) -> Json<AuthMeResponse> {
    Json(AuthMeResponse { user })
}

pub async fn request_otp(
    State(state): State<AppState>,
    ClientIp(client_ip): ClientIp,
    headers: HeaderMap,
    raw: Result<Json<RequestOtpBody>, JsonRejection>,
) -> Result<Json<RequestOtpResponse>, AppError> {
    require_csrf_header(&headers)?;
    state.auth_limiter.check(client_ip)?;

    let Json(body) = raw.map_err(|_| AppError::bad_request("Dữ liệu JSON không hợp lệ."))?;
    let normalized = normalize_gmail(&body.email)?;

    if !state.email.is_configured() {
        return Err(AppError::service_unavailable(
            "Chức năng gửi mã OTP qua email chưa được cấu hình trên máy chủ.",
        ));
    }

    let (recent_cooldown,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*)::BIGINT FROM email_otps \
         WHERE email = $1 AND created_at > now() - make_interval(secs => $2)",
    )
    .bind(&normalized)
    .bind(OTP_COOLDOWN_SECONDS as f64)
    .fetch_one(&state.pool)
    .await?;

    if recent_cooldown > 0 {
        return Err(AppError::rate_limited(
            "Vui lòng chờ 60 giây trước khi yêu cầu mã OTP mới.",
        ));
    }

    let (recent_15m,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*)::BIGINT FROM email_otps \
         WHERE email = $1 AND created_at > now() - interval '15 minutes'",
    )
    .bind(&normalized)
    .fetch_one(&state.pool)
    .await?;

    if recent_15m >= OTP_MAX_PER_15M {
        return Err(AppError::rate_limited(
            "Bạn đã yêu cầu quá nhiều mã OTP. Vui lòng thử lại sau 15 phút.",
        ));
    }

    let otp_code = generate_otp_code()?;
    let salt = generate_hex_token(16)?;
    let code_hash = hash_otp(&salt, &otp_code);

    email::send_otp_email(&state.http_client, &state.email, &normalized, &otp_code).await?;

    let mut tx = state.pool.begin().await?;
    sqlx::query("UPDATE email_otps SET consumed_at = now() WHERE email = $1 AND consumed_at IS NULL")
        .bind(&normalized)
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        "INSERT INTO email_otps (email, salt, code_hash, expires_at) \
         VALUES ($1, $2, $3, now() + make_interval(secs => $4))",
    )
    .bind(&normalized)
    .bind(&salt)
    .bind(&code_hash)
    .bind(OTP_TTL_SECONDS as f64)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(RequestOtpResponse {
        email: normalized,
        expires_in_seconds: OTP_TTL_SECONDS,
        cooldown_seconds: OTP_COOLDOWN_SECONDS,
    }))
}

pub async fn verify_otp(
    State(state): State<AppState>,
    ClientIp(client_ip): ClientIp,
    headers: HeaderMap,
    raw: Result<Json<VerifyOtpBody>, JsonRejection>,
) -> Result<impl IntoResponse, AppError> {
    require_csrf_header(&headers)?;
    state.auth_limiter.check(client_ip)?;

    let Json(body) = raw.map_err(|_| AppError::bad_request("Dữ liệu JSON không hợp lệ."))?;
    let normalized = normalize_gmail(&body.email)?;
    let code = validate_otp_format(&body.code)?;

    let mut tx = state.pool.begin().await?;
    let latest = sqlx::query_as::<_, (Uuid, String, String, i16, DateTime<Utc>)>(
        "SELECT id, salt, code_hash, attempts, expires_at \
         FROM email_otps \
         WHERE email = $1 AND consumed_at IS NULL \
         ORDER BY created_at DESC \
         LIMIT 1 \
         FOR UPDATE",
    )
    .bind(&normalized)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((otp_id, salt, code_hash, attempts, expires_at)) = latest else {
        return Err(AppError::bad_request(
            "Mã OTP không hợp lệ hoặc đã hết hạn. Vui lòng gửi lại mã mới.",
        ));
    };

    if expires_at <= Utc::now() {
        sqlx::query("UPDATE email_otps SET consumed_at = now() WHERE id = $1")
            .bind(otp_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(AppError::bad_request(
            "Mã OTP đã hết hạn. Vui lòng gửi lại mã mới.",
        ));
    }

    if attempts >= OTP_MAX_ATTEMPTS {
        sqlx::query("UPDATE email_otps SET consumed_at = now() WHERE id = $1")
            .bind(otp_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(AppError::bad_request(
            "Bạn đã nhập sai quá số lần cho phép. Vui lòng gửi lại mã mới.",
        ));
    }

    if !verify_otp_hash(&salt, &code, &code_hash) {
        let next_attempts = attempts.saturating_add(1);
        if next_attempts >= OTP_MAX_ATTEMPTS {
            sqlx::query("UPDATE email_otps SET attempts = $1, consumed_at = now() WHERE id = $2")
                .bind(next_attempts)
                .bind(otp_id)
                .execute(&mut *tx)
                .await?;
        } else {
            sqlx::query("UPDATE email_otps SET attempts = $1 WHERE id = $2")
                .bind(next_attempts)
                .bind(otp_id)
                .execute(&mut *tx)
                .await?;
        }
        tx.commit().await?;
        return Err(AppError::bad_request(
            "Mã OTP không đúng. Vui lòng kiểm tra lại.",
        ));
    }

    sqlx::query("UPDATE email_otps SET consumed_at = now() WHERE id = $1")
        .bind(otp_id)
        .execute(&mut *tx)
        .await?;

    let (user_id, email): (Uuid, String) = sqlx::query_as(
        "INSERT INTO users (email) VALUES ($1) \
         ON CONFLICT (email) DO UPDATE SET last_login_at = now() \
         RETURNING id, email",
    )
    .bind(&normalized)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query("DELETE FROM user_sessions WHERE user_id = $1 AND expires_at <= now()")
        .bind(user_id)
        .execute(&mut *tx)
        .await?;

    let raw_token = generate_hex_token(32)?;
    let token_hash = sha256_hex(&raw_token);
    sqlx::query(
        "INSERT INTO user_sessions (user_id, token_hash, expires_at) \
         VALUES ($1, $2, now() + make_interval(secs => $3))",
    )
    .bind(user_id)
    .bind(&token_hash)
    .bind(SESSION_TTL_SECONDS as f64)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    let cookie = build_session_cookie(&raw_token, state.cookie_secure);
    let cookie_val = HeaderValue::from_str(&cookie).map_err(|_| AppError::Internal)?;

    Ok((
        [(header::SET_COOKIE, cookie_val)],
        Json(AuthMeResponse {
            user: Some(AuthUser { id: user_id, email }),
        }),
    ))
}

pub async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, AppError> {
    require_csrf_header(&headers)?;

    if let Some(token) = extract_cookie(&headers, SESSION_COOKIE_NAME) {
        let token_hash = sha256_hex(&token);
        sqlx::query("DELETE FROM user_sessions WHERE token_hash = $1")
            .bind(&token_hash)
            .execute(&state.pool)
            .await?;
    }

    let cookie = build_clear_session_cookie(state.cookie_secure);
    let cookie_val = HeaderValue::from_str(&cookie).map_err(|_| AppError::Internal)?;

    Ok((StatusCode::NO_CONTENT, [(header::SET_COOKIE, cookie_val)]))
}
