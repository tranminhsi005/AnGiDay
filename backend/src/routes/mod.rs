use std::fmt;
use std::time::Duration;

use axum::extract::DefaultBodyLimit;
use axum::http::{header, HeaderValue, Method};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::{json, Value};
use sqlx::PgPool;
use tower_http::cors::CorsLayer;
use tower_http::trace::TraceLayer;

use crate::rate_limit::IpRateLimiter;

pub mod dishes;
pub mod images;
pub mod spin;
pub mod tags;

const WRITE_LIMIT_PER_MIN: u32 = 30;
const UPLOAD_LIMIT_PER_MIN: u32 = 10;
const IMAGE_BODY_LIMIT_BYTES: usize = crate::validation::MAX_IMAGE_BYTES + 1024 * 1024;

#[derive(Clone)]
pub struct StorageConfig {
    pub supabase_url: String,
    pub supabase_secret_key: String,
    pub supabase_bucket: String,
}

impl fmt::Debug for StorageConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("StorageConfig")
            .field("supabase_url", &self.supabase_url)
            .field("supabase_secret_key", &"[REDACTED]")
            .field("supabase_bucket", &self.supabase_bucket)
            .finish()
    }
}

#[derive(Clone, Debug)]
pub struct AppState {
    pub pool: PgPool,
    pub storage: StorageConfig,
    pub http_client: reqwest::Client,
    pub write_limiter: IpRateLimiter,
    pub upload_limiter: IpRateLimiter,
}

impl AppState {
    pub fn new(pool: PgPool, storage: StorageConfig) -> Self {
        let http_client = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .user_agent("an-gi-gio-backend/0.1")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            pool,
            storage,
            http_client,
            write_limiter: IpRateLimiter::new(WRITE_LIMIT_PER_MIN, Duration::from_secs(60)),
            upload_limiter: IpRateLimiter::new(UPLOAD_LIMIT_PER_MIN, Duration::from_secs(60)),
        }
    }
}

pub fn build_router(state: AppState, frontend_origin: &str) -> Result<Router, String> {
    let origin = frontend_origin
        .parse::<HeaderValue>()
        .map_err(|_| "FRONTEND_ORIGIN không phải origin hợp lệ".to_string())?;

    let cors = CorsLayer::new()
        .allow_origin(origin)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([header::CONTENT_TYPE, header::ACCEPT]);

    Ok(Router::new()
        .route("/health", get(health_check))
        .route("/api/tags", get(tags::list_tags))
        .route("/api/spin", get(spin::spin))
        .route(
            "/api/dishes",
            get(dishes::list_dishes).post(dishes::create_dish),
        )
        .route(
            "/api/dishes/{id}",
            get(dishes::get_dish)
                .put(dishes::update_dish)
                .delete(dishes::delete_dish),
        )
        .route(
            "/api/images",
            post(images::upload_image).layer(DefaultBodyLimit::max(IMAGE_BODY_LIMIT_BYTES)),
        )
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state))
}

async fn health_check() -> Json<Value> {
    Json(json!({ "status": "ok" }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{to_bytes, Body};
    use axum::http::{Request, StatusCode};
    use sqlx::postgres::PgPoolOptions;
    use tower::ServiceExt;

    fn test_state(write_limit: u32, upload_limit: u32) -> AppState {
        let pool = PgPoolOptions::new()
            .connect_lazy("postgresql://postgres:postgres@localhost:5432/unused")
            .unwrap();
        let storage = StorageConfig {
            supabase_url: "https://demo-project.supabase.co".into(),
            supabase_secret_key: "sb_secret_test_only".into(),
            supabase_bucket: "dish-images".into(),
        };
        let mut state = AppState::new(pool, storage);
        state.write_limiter = IpRateLimiter::new(write_limit, Duration::from_secs(60));
        state.upload_limiter = IpRateLimiter::new(upload_limit, Duration::from_secs(60));
        state
    }

    fn test_router() -> Router {
        build_router(test_state(30, 10), "http://localhost:5173").unwrap()
    }

    fn multipart_body(boundary: &str, filename: &str, content: &[u8]) -> Vec<u8> {
        let mut body = Vec::new();
        body.extend_from_slice(
            format!(
                "--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\nContent-Type: image/jpeg\r\n\r\n"
            )
            .as_bytes(),
        );
        body.extend_from_slice(content);
        body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
        body
    }

    #[tokio::test]
    async fn health_endpoint_returns_ok_with_cors_header() {
        let app = test_router();
        let req = Request::builder()
            .uri("/health")
            .header(header::ORIGIN, "http://localhost:5173")
            .body(Body::empty())
            .unwrap();

        let resp = app.oneshot(req).await.unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        assert_eq!(
            resp.headers()
                .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
                .and_then(|v| v.to_str().ok()),
            Some("http://localhost:5173")
        );
    }

    #[tokio::test]
    async fn spin_validation_errors_return_standard_json_envelope() {
        let cases = [
            "/api/spin?mode=invalid",
            "/api/spin?min=50000&max=10000",
            "/api/spin?reroll=food",
            "/api/spin?tag=khong-ton-tai",
        ];

        for uri in cases {
            let app = test_router();
            let req = Request::builder().uri(uri).body(Body::empty()).unwrap();
            let resp = app.oneshot(req).await.unwrap();
            assert_eq!(resp.status(), StatusCode::BAD_REQUEST, "uri={uri}");
            let bytes = to_bytes(resp.into_body(), 1024 * 64).await.unwrap();
            let json: Value = serde_json::from_slice(&bytes).unwrap();
            assert_eq!(json["error"]["code"], "BAD_REQUEST", "uri={uri}");
        }
    }

    #[tokio::test]
    async fn create_dish_rejects_invalid_payload_and_enforces_rate_limit() {
        let app = build_router(test_state(1, 10), "http://localhost:5173").unwrap();
        let invalid_json = json!({
            "name": "Món lỗi",
            "kind": "food",
            "price_min": 20000,
            "price_max": 40000,
            "tags": ["an-no"],
            "meal_times": ["noon"],
            "has_seafood": true,
            "is_spicy": false,
            "is_vegetarian": true,
            "is_soup": false
        });

        let req1 = Request::builder()
            .method(Method::POST)
            .uri("/api/dishes")
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(invalid_json.to_string()))
            .unwrap();
        let resp1 = app.clone().oneshot(req1).await.unwrap();
        assert_eq!(resp1.status(), StatusCode::BAD_REQUEST);

        let req2 = Request::builder()
            .method(Method::POST)
            .uri("/api/dishes")
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(invalid_json.to_string()))
            .unwrap();
        let resp2 = app.oneshot(req2).await.unwrap();
        assert_eq!(resp2.status(), StatusCode::TOO_MANY_REQUESTS);
        let bytes = to_bytes(resp2.into_body(), 1024 * 64).await.unwrap();
        let json: Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(json["error"]["code"], "RATE_LIMITED");
    }

    #[tokio::test]
    async fn upload_image_rejects_oversize_and_fake_magic_bytes() {
        let boundary = "TESTBOUNDARY123";
        let big = vec![0xFFu8; crate::validation::MAX_IMAGE_BYTES + 1];
        let req_big = Request::builder()
            .method(Method::POST)
            .uri("/api/images")
            .header(
                header::CONTENT_TYPE,
                format!("multipart/form-data; boundary={boundary}"),
            )
            .body(Body::from(multipart_body(boundary, "big.jpg", &big)))
            .unwrap();
        let resp_big = test_router().oneshot(req_big).await.unwrap();
        assert_eq!(resp_big.status(), StatusCode::PAYLOAD_TOO_LARGE);

        let req_fake = Request::builder()
            .method(Method::POST)
            .uri("/api/images")
            .header(
                header::CONTENT_TYPE,
                format!("multipart/form-data; boundary={boundary}"),
            )
            .body(Body::from(multipart_body(
                boundary,
                "fake.jpg",
                b"not actually an image",
            )))
            .unwrap();
        let resp_fake = test_router().oneshot(req_fake).await.unwrap();
        assert_eq!(resp_fake.status(), StatusCode::BAD_REQUEST);
    }
}
