use std::env;
use std::net::SocketAddr;

use tracing_subscriber::EnvFilter;

use an_gi_gio_backend::config::{Config, DbConfig};
use an_gi_gio_backend::routes::{AppState, StorageConfig};
use an_gi_gio_backend::{db, routes, seed};

#[tokio::main]
async fn main() {
    let _ = dotenvy::dotenv();

    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("info,tower_http=info")),
        )
        .init();

    let command = env::args().nth(1);
    let result = match command.as_deref() {
        Some("migrate") => cmd_migrate().await,
        Some("seed") => cmd_seed().await,
        Some(other) => {
            tracing::error!("Lệnh không hợp lệ: {other}. Chỉ hỗ trợ: migrate | seed");
            std::process::exit(1);
        }
        None => cmd_serve().await,
    };

    if let Err(err) = result {
        tracing::error!("Ứng dụng dừng do lỗi: {err}");
        std::process::exit(1);
    }
}

async fn cmd_migrate() -> Result<(), String> {
    let cfg = DbConfig::from_env()?;
    let pool = db::create_pool(&cfg.database_url)
        .await
        .map_err(|e| format!("Không thể kết nối database: {e}"))?;

    db::run_migrations(&pool)
        .await
        .map_err(|e| format!("Chạy migration thất bại: {e}"))?;

    tracing::info!("Đã chạy migration thành công.");
    Ok(())
}

async fn cmd_seed() -> Result<(), String> {
    let cfg = DbConfig::from_env()?;
    let pool = db::create_pool(&cfg.database_url)
        .await
        .map_err(|e| format!("Không thể kết nối database: {e}"))?;

    let summary = seed::run_seed(&pool)
        .await
        .map_err(|e| format!("Chạy seed thất bại: {e}"))?;

    tracing::info!(
        total_defined = summary.total_defined,
        dishes_inserted = summary.dishes_inserted,
        dish_tags_inserted = summary.dish_tags_inserted,
        "Hoàn tất seed dữ liệu mẫu."
    );
    Ok(())
}

async fn cmd_serve() -> Result<(), String> {
    let cfg = Config::from_env()?;
    tracing::info!(config = ?cfg, "Đang khởi động backend Ăn Gì Giờ?");

    let pool = db::create_pool(&cfg.database_url)
        .await
        .map_err(|e| format!("Không thể kết nối database: {e}"))?;

    db::run_migrations(&pool)
        .await
        .map_err(|e| format!("Chạy migration thất bại: {e}"))?;

    let cookie_secure = cfg.frontend_origin.starts_with("https://");
    if !cfg.email.is_configured() {
        tracing::warn!(
            "Chưa cấu hình BREVO_API_KEY/BREVO_SENDER_EMAIL — chức năng gửi mã OTP Gmail sẽ tạm trả 503."
        );
    }

    let state = AppState::new(
        pool,
        StorageConfig {
            supabase_url: cfg.supabase_url,
            supabase_secret_key: cfg.supabase_secret_key,
            supabase_bucket: cfg.supabase_bucket,
        },
        cfg.email,
        cookie_secure,
    );
    let app = routes::build_router(state, &cfg.frontend_origin)?;

    let addr = SocketAddr::from(([0, 0, 0, 0], cfg.port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|e| format!("Không thể bind cổng {}: {e}", cfg.port))?;

    tracing::info!("Backend đang lắng nghe tại http://{addr}");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
    .map_err(|e| format!("Lỗi máy chủ HTTP: {e}"))?;

    Ok(())
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    tracing::info!("Đang tắt server...");
}
