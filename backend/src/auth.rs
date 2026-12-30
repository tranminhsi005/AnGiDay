use axum::extract::FromRequestParts;
use axum::http::header;
use axum::http::request::Parts;
use axum::http::HeaderMap;
use serde::Serialize;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use uuid::Uuid;

use crate::error::AppError;
use crate::routes::AppState;

pub const SESSION_COOKIE_NAME: &str = "angi_session";
pub const CSRF_HEADER_NAME: &str = "x-requested-with";
pub const CSRF_HEADER_VALUE: &str = "AnGi";

pub const OTP_TTL_SECONDS: i64 = 300;
pub const OTP_COOLDOWN_SECONDS: i64 = 60;
pub const OTP_MAX_ATTEMPTS: i16 = 5;
pub const OTP_MAX_PER_15M: i64 = 5;
pub const SESSION_TTL_SECONDS: i64 = 30 * 24 * 60 * 60;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct AuthUser {
    pub id: Uuid,
    pub email: String,
}

pub fn normalize_gmail(raw: &str) -> Result<String, AppError> {
    let email = raw.trim().to_ascii_lowercase();
    if email.len() > 254 || email.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(AppError::bad_request("Địa chỉ Gmail không hợp lệ."));
    }

    let Some((local, domain)) = email.split_once('@') else {
        return Err(AppError::bad_request(
            "Vui lòng nhập đúng địa chỉ Gmail (@gmail.com).",
        ));
    };

    if domain != "gmail.com" || local.is_empty() || local.len() > 64 {
        return Err(AppError::bad_request(
            "Hiện chỉ hỗ trợ đăng nhập bằng địa chỉ @gmail.com.",
        ));
    }

    if local.starts_with('.') || local.ends_with('.') || local.contains("..") {
        return Err(AppError::bad_request("Địa chỉ Gmail không hợp lệ."));
    }

    let valid_chars = local
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'.' | b'+' | b'_' | b'-'));
    if !valid_chars {
        return Err(AppError::bad_request("Địa chỉ Gmail chứa ký tự không hợp lệ."));
    }

    Ok(email)
}

pub fn validate_otp_format(raw: &str) -> Result<String, AppError> {
    let code = raw.trim();
    if code.len() != 6 || !code.bytes().all(|b| b.is_ascii_digit()) {
        return Err(AppError::bad_request("Mã OTP phải gồm đúng 6 chữ số."));
    }
    Ok(code.to_string())
}

pub fn generate_otp_code() -> Result<String, AppError> {
    const RANGE: u32 = 1_000_000;
    let limit = (u32::MAX / RANGE) * RANGE;
    let mut buf = [0u8; 4];

    loop {
        getrandom::getrandom(&mut buf).map_err(|err| {
            tracing::error!(error = ?err, "Không thể sinh số ngẫu nhiên cho OTP");
            AppError::Internal
        })?;
        let sample = u32::from_le_bytes(buf);
        if sample < limit {
            return Ok(format!("{:06}", sample % RANGE));
        }
    }
}

pub fn generate_hex_token(byte_len: usize) -> Result<String, AppError> {
    let mut buf = vec![0u8; byte_len];
    getrandom::getrandom(&mut buf).map_err(|err| {
        tracing::error!(error = ?err, "Không thể sinh token ngẫu nhiên");
        AppError::Internal
    })?;
    Ok(hex::encode(buf))
}

pub fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

pub fn hash_otp(salt: &str, code: &str) -> String {
    sha256_hex(&format!("{salt}:{code}"))
}

pub fn verify_otp_hash(salt: &str, code: &str, expected_hex: &str) -> bool {
    let computed = hash_otp(salt, code);
    computed.as_bytes().ct_eq(expected_hex.as_bytes()).into()
}

pub fn extract_cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    for header_val in headers.get_all(header::COOKIE) {
        let Ok(raw) = header_val.to_str() else {
            continue;
        };
        for pair in raw.split(';') {
            let trimmed = pair.trim();
            if let Some((k, v)) = trimmed.split_once('=') {
                if k.trim() == name {
                    let val = v.trim();
                    if !val.is_empty() {
                        return Some(val.to_string());
                    }
                }
            }
        }
    }
    None
}

pub fn build_session_cookie(token: &str, secure: bool) -> String {
    if secure {
        format!(
            "{SESSION_COOKIE_NAME}={token}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age={SESSION_TTL_SECONDS}"
        )
    } else {
        format!(
            "{SESSION_COOKIE_NAME}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}"
        )
    }
}

pub fn build_clear_session_cookie(secure: bool) -> String {
    if secure {
        format!(
            "{SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0"
        )
    } else {
        format!("{SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0")
    }
}

pub fn require_csrf_header(headers: &HeaderMap) -> Result<(), AppError> {
    let value = headers
        .get(CSRF_HEADER_NAME)
        .and_then(|v| v.to_str().ok())
        .map(str::trim);

    if value == Some(CSRF_HEADER_VALUE) {
        Ok(())
    } else {
        Err(AppError::bad_request(
            "Thiếu header xác thực yêu cầu. Vui lòng tải lại trang và thử lại.",
        ))
    }
}

async fn resolve_session_user(headers: &HeaderMap, state: &AppState) -> Option<AuthUser> {
    let token = extract_cookie(headers, SESSION_COOKIE_NAME)?;
    if token.len() < 32 || token.len() > 256 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }

    let token_hash = sha256_hex(&token);
    let row = sqlx::query_as::<_, (Uuid, String)>(
        "SELECT u.id, u.email \
         FROM user_sessions s \
         JOIN users u ON u.id = s.user_id \
         WHERE s.token_hash = $1 AND s.expires_at > now()",
    )
    .bind(&token_hash)
    .fetch_optional(&state.pool)
    .await;

    match row {
        Ok(Some((id, email))) => Some(AuthUser { id, email }),
        Ok(None) => None,
        Err(err) => {
            tracing::error!(error = ?err, "Lỗi kiểm tra phiên đăng nhập");
            None
        }
    }
}

#[derive(Debug, Clone)]
pub struct OptionalUser(pub Option<AuthUser>);

impl FromRequestParts<AppState> for OptionalUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        Ok(Self(resolve_session_user(&parts.headers, state).await))
    }
}

#[derive(Debug, Clone)]
pub struct AuthenticatedUser(pub AuthUser);

impl FromRequestParts<AppState> for AuthenticatedUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        match resolve_session_user(&parts.headers, state).await {
            Some(user) => Ok(Self(user)),
            None => Err(AppError::unauthorized(
                "Vui lòng đăng nhập bằng Gmail để tiếp tục.",
            )),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn normalize_gmail_accepts_valid_and_rejects_invalid_addresses() {
        assert_eq!(
            normalize_gmail("  Tran.Minh_Si+1@Gmail.COM ").unwrap(),
            "tran.minh_si+1@gmail.com"
        );
        assert!(normalize_gmail("").is_err());
        assert!(normalize_gmail("user@yahoo.com").is_err());
        assert!(normalize_gmail("user@gmail.com.evil.com").is_err());
        assert!(normalize_gmail(".user@gmail.com").is_err());
        assert!(normalize_gmail("user.@gmail.com").is_err());
        assert!(normalize_gmail("us..er@gmail.com").is_err());
        assert!(normalize_gmail("us er@gmail.com").is_err());
        assert!(normalize_gmail("@gmail.com").is_err());
    }

    #[test]
    fn validate_otp_format_requires_six_ascii_digits() {
        assert_eq!(validate_otp_format(" 012345 ").unwrap(), "012345");
        assert!(validate_otp_format("12345").is_err());
        assert!(validate_otp_format("1234567").is_err());
        assert!(validate_otp_format("12a456").is_err());
    }

    #[test]
    fn otp_generation_and_hash_verification_work() {
        let code = generate_otp_code().unwrap();
        assert_eq!(code.len(), 6);
        assert!(code.bytes().all(|b| b.is_ascii_digit()));

        let salt = generate_hex_token(16).unwrap();
        assert_eq!(salt.len(), 32);
        let hash = hash_otp(&salt, &code);
        assert_eq!(hash.len(), 64);
        assert!(verify_otp_hash(&salt, &code, &hash));
        assert!(!verify_otp_hash(&salt, "000000", &hash) || code == "000000");
        assert!(!verify_otp_hash("other-salt", &code, &hash));
    }

    #[test]
    fn cookies_and_csrf_header_behave_properly() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::COOKIE,
            HeaderValue::from_static("foo=bar; angi_session=abc123; baz=qux"),
        );
        assert_eq!(
            extract_cookie(&headers, SESSION_COOKIE_NAME).as_deref(),
            Some("abc123")
        );
        assert_eq!(extract_cookie(&headers, "missing"), None);

        let secure_cookie = build_session_cookie("tok", true);
        assert!(secure_cookie.contains("HttpOnly"));
        assert!(secure_cookie.contains("Secure"));
        assert!(secure_cookie.contains("SameSite=None"));
        assert!(secure_cookie.contains("Partitioned"));

        let dev_cookie = build_session_cookie("tok", false);
        assert!(dev_cookie.contains("HttpOnly"));
        assert!(dev_cookie.contains("SameSite=Lax"));
        assert!(!dev_cookie.contains("Secure;"));

        let clear = build_clear_session_cookie(true);
        assert!(clear.contains("Max-Age=0"));

        assert!(require_csrf_header(&headers).is_err());
        headers.insert(CSRF_HEADER_NAME, HeaderValue::from_static(CSRF_HEADER_VALUE));
        assert!(require_csrf_header(&headers).is_ok());
    }
}
