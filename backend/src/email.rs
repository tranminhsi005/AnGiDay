use std::time::Duration;

use reqwest::header;
use serde_json::json;

use crate::config::EmailConfig;
use crate::error::AppError;

const BREVO_SEND_URL: &str = "https://api.brevo.com/v3/smtp/email";
const EMAIL_TIMEOUT: Duration = Duration::from_secs(15);

pub async fn send_otp_email(
    client: &reqwest::Client,
    cfg: &EmailConfig,
    to_email: &str,
    otp_code: &str,
) -> Result<(), AppError> {
    let (Some(api_key), Some(sender_email)) = (
        cfg.brevo_api_key.as_deref().map(str::trim).filter(|v| !v.is_empty()),
        cfg.brevo_sender_email
            .as_deref()
            .map(str::trim)
            .filter(|v| !v.is_empty()),
    ) else {
        tracing::warn!("Yêu cầu gửi OTP nhưng chưa cấu hình BREVO_API_KEY/BREVO_SENDER_EMAIL");
        return Err(AppError::service_unavailable(
            "Chức năng gửi mã OTP qua email chưa được cấu hình trên máy chủ.",
        ));
    };

    let subject = format!("Mã xác thực Ăn Gì Giờ?: {otp_code}");
    let text_content = format!(
        "Mã OTP đăng nhập Ăn Gì Giờ? của bạn là: {otp_code}\n\nMã có hiệu lực trong 5 phút. Nếu bạn không yêu cầu mã này, hãy bỏ qua email."
    );
    let html_content = format!(
        "<div style=\"font-family:'Be Vietnam Pro',system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#fbf6f0;color:#1f1612;border-radius:16px;border:1px solid #e4d8ca\">
  <h2 style=\"margin:0 0 8px;color:#c2410c\">Ăn Gì Giờ?</h2>
  <p style=\"margin:0 0 16px;font-size:15px\">Mã xác thực đăng nhập Gmail của bạn là:</p>
  <div style=\"font-size:32px;font-weight:800;letter-spacing:0.25em;text-align:center;padding:16px;background:#fff;border:2px dashed #c2410c;border-radius:12px;color:#1f1612\">{otp_code}</div>
  <p style=\"margin:16px 0 0;font-size:13px;color:#6b5b50\">Mã có hiệu lực trong <strong>5 phút</strong>. Không chia sẻ mã này cho bất kỳ ai.</p>
</div>"
    );

    let payload = json!({
        "sender": {
            "name": cfg.brevo_sender_name,
            "email": sender_email,
        },
        "to": [{ "email": to_email }],
        "subject": subject,
        "textContent": text_content,
        "htmlContent": html_content,
    });

    let response = client
        .post(BREVO_SEND_URL)
        .timeout(EMAIL_TIMEOUT)
        .header("api-key", api_key)
        .header(header::ACCEPT, "application/json")
        .header(header::CONTENT_TYPE, "application/json")
        .body(payload.to_string())
        .send()
        .await
        .map_err(|err| {
            tracing::error!(error = %err, "Không thể kết nối tới Brevo HTTP API");
            AppError::service_unavailable(
                "Không gửi được email OTP lúc này. Vui lòng thử lại sau.",
            )
        })?;

    if !response.status().is_success() {
        let status = response.status();
        tracing::error!(status = %status, "Brevo API trả về lỗi khi gửi OTP");
        return Err(AppError::service_unavailable(
            "Không gửi được email OTP lúc này. Vui lòng thử lại sau.",
        ));
    }

    Ok(())
}
