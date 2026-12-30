use std::env;
use std::fmt;

#[derive(Clone)]
pub struct DbConfig {
    pub database_url: String,
}

impl fmt::Debug for DbConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("DbConfig")
            .field("database_url", &"[REDACTED]")
            .finish()
    }
}

impl DbConfig {
    pub fn from_env() -> Result<Self, String> {
        Ok(Self {
            database_url: require_env("DATABASE_URL")?,
        })
    }
}

#[derive(Clone, Default)]
pub struct EmailConfig {
    pub brevo_api_key: Option<String>,
    pub brevo_sender_email: Option<String>,
    pub brevo_sender_name: String,
}

impl fmt::Debug for EmailConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("EmailConfig")
            .field(
                "brevo_api_key",
                &self.brevo_api_key.as_ref().map(|_| "[REDACTED]"),
            )
            .field("brevo_sender_email", &self.brevo_sender_email)
            .field("brevo_sender_name", &self.brevo_sender_name)
            .finish()
    }
}

impl EmailConfig {
    pub fn from_env() -> Self {
        let sender_name = optional_env("BREVO_SENDER_NAME")
            .unwrap_or_else(|| "Ăn Gì Giờ?".to_string());

        Self {
            brevo_api_key: optional_env("BREVO_API_KEY"),
            brevo_sender_email: optional_env("BREVO_SENDER_EMAIL"),
            brevo_sender_name: sender_name,
        }
    }

    pub fn is_configured(&self) -> bool {
        self.brevo_api_key
            .as_deref()
            .is_some_and(|v| !v.trim().is_empty())
            && self
                .brevo_sender_email
                .as_deref()
                .is_some_and(|v| !v.trim().is_empty())
    }
}

#[derive(Clone)]
pub struct Config {
    pub database_url: String,
    pub supabase_url: String,
    pub supabase_secret_key: String,
    pub supabase_bucket: String,
    pub frontend_origin: String,
    pub email: EmailConfig,
    pub port: u16,
}

impl fmt::Debug for Config {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Config")
            .field("database_url", &"[REDACTED]")
            .field("supabase_url", &self.supabase_url)
            .field("supabase_secret_key", &"[REDACTED]")
            .field("supabase_bucket", &self.supabase_bucket)
            .field("frontend_origin", &self.frontend_origin)
            .field("email", &self.email)
            .field("port", &self.port)
            .finish()
    }
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let port = match env::var("PORT") {
            Ok(raw) if !raw.trim().is_empty() => raw
                .trim()
                .parse::<u16>()
                .map_err(|_| format!("Biến môi trường PORT không hợp lệ: {raw}"))?,
            _ => 3000,
        };

        Ok(Self {
            database_url: require_env("DATABASE_URL")?,
            supabase_url: require_env("SUPABASE_URL")?,
            supabase_secret_key: require_env("SUPABASE_SECRET_KEY")?,
            supabase_bucket: require_env("SUPABASE_BUCKET")?,
            frontend_origin: require_env("FRONTEND_ORIGIN")?,
            email: EmailConfig::from_env(),
            port,
        })
    }
}

fn require_env(key: &str) -> Result<String, String> {
    match env::var(key) {
        Ok(val) if !val.trim().is_empty() => Ok(val.trim().to_string()),
        _ => Err(format!("Thiếu biến môi trường bắt buộc: {key}")),
    }
}

fn optional_env(key: &str) -> Option<String> {
    env::var(key)
        .ok()
        .map(|val| val.trim().to_string())
        .filter(|val| !val.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_debug_redacts_secrets() {
        let cfg = Config {
            database_url: "postgresql://user:supersecretpass@host:5432/db".into(),
            supabase_url: "https://example.supabase.co".into(),
            supabase_secret_key: "sb_secret_very_sensitive_value".into(),
            supabase_bucket: "dish-images".into(),
            frontend_origin: "http://localhost:5173".into(),
            email: EmailConfig {
                brevo_api_key: Some("xkeysib_super_secret_brevo_key".into()),
                brevo_sender_email: Some("sender@gmail.com".into()),
                brevo_sender_name: "Ăn Gì Giờ?".into(),
            },
            port: 3000,
        };

        let rendered = format!("{cfg:?}");
        assert!(!rendered.contains("supersecretpass"));
        assert!(!rendered.contains("sb_secret_very_sensitive_value"));
        assert!(!rendered.contains("xkeysib_super_secret_brevo_key"));
        assert!(rendered.contains("[REDACTED]"));
        assert!(rendered.contains("dish-images"));
        assert!(rendered.contains("http://localhost:5173"));
        assert!(cfg.email.is_configured());
    }

    #[test]
    fn email_config_reports_unconfigured_when_missing_fields() {
        assert!(!EmailConfig::default().is_configured());
        assert!(
            !(EmailConfig {
                brevo_api_key: Some("key".into()),
                brevo_sender_email: None,
                brevo_sender_name: "Ăn Gì Giờ?".into(),
            })
            .is_configured()
        );
    }

    #[test]
    fn db_config_debug_redacts_database_url() {
        let cfg = DbConfig {
            database_url: "postgresql://postgres:mysecret@localhost:5432/angi".into(),
        };

        let rendered = format!("{cfg:?}");
        assert!(!rendered.contains("mysecret"));
        assert!(rendered.contains("[REDACTED]"));
    }
}
