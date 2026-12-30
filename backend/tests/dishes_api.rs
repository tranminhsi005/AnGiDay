//! Integration tests CRUD quản lý món trên PostgreSQL local qua `TEST_DATABASE_URL`.
//! Tuyệt đối KHÔNG đọc `.env` và luôn gọi `db::assert_not_supabase`.
//!
//! Chạy:
//!   $env:TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/angi_test"
//!   cargo test --test dishes_api -- --ignored --test-threads=1

use axum::body::{to_bytes, Body};
use axum::http::{header, Method, Request, StatusCode};
use axum::Router;
use serde_json::{json, Value};
use sqlx::PgPool;
use tower::ServiceExt;

use an_gi_gio_backend::db;
use an_gi_gio_backend::routes::{self, AppState, StorageConfig};

async fn setup_test_app() -> (PgPool, Router) {
    let url = std::env::var("TEST_DATABASE_URL")
        .expect("Cần đặt biến môi trường TEST_DATABASE_URL trỏ tới Postgres local");
    db::assert_not_supabase(&url);

    let pool = db::create_pool(&url).await.expect("Không kết nối được Postgres test");
    db::run_migrations(&pool).await.expect("Chạy migration test thất bại");
    sqlx::query("TRUNCATE TABLE dish_tags, dishes RESTART IDENTITY")
        .execute(&pool)
        .await
        .expect("Dọn bảng test thất bại");

    let state = AppState::new(
        pool.clone(),
        StorageConfig {
            supabase_url: "https://demo-project.supabase.co".into(),
            supabase_secret_key: "sb_secret_test_only".into(),
            supabase_bucket: "dish-images".into(),
        },
    );
    let app = routes::build_router(state, "http://localhost:5173").unwrap();
    (pool, app)
}

async fn send_json(app: &Router, method: Method, uri: &str, body: Option<Value>) -> (StatusCode, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    let req_body = if let Some(val) = body {
        builder = builder.header(header::CONTENT_TYPE, "application/json");
        Body::from(val.to_string())
    } else {
        Body::empty()
    };
    let resp = app.clone().oneshot(builder.body(req_body).unwrap()).await.unwrap();
    let status = resp.status();
    let bytes = to_bytes(resp.into_body(), 1024 * 1024).await.unwrap();
    let json = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap()
    };
    (status, json)
}

#[tokio::test]
#[ignore = "Cần TEST_DATABASE_URL trỏ Postgres local (không dùng Supabase)"]
async fn dishes_crud_search_filter_pagination_and_soft_delete() {
    let (pool, app) = setup_test_app().await;

    let payload = json!({
        "name": "Bún bò Huế đặc biệt",
        "kind": "food",
        "price_min": 45000,
        "price_max": 70000,
        "tags": ["an-no", "hen-ho"],
        "meal_times": ["morning", "evening"],
        "has_seafood": false,
        "is_spicy": true,
        "is_vegetarian": false,
        "is_soup": true,
        "maps_url": "https://maps.app.goo.gl/test123",
        "open_time": "06:30",
        "close_time": "14:00"
    });

    let (status, created) = send_json(&app, Method::POST, "/api/dishes", Some(payload)).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created["open_time"], "06:30");
    assert_eq!(created["close_time"], "14:00");
    let id = created["id"].as_str().unwrap().to_string();

    let (status, fetched) = send_json(&app, Method::GET, &format!("/api/dishes/{id}"), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(fetched["name"], "Bún bò Huế đặc biệt");

    let (status, list) = send_json(
        &app,
        Method::GET,
        "/api/dishes?q=hu%E1%BA%BF&kind=food&tag=an-no&page=1&limit=10",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(list["total"], 1);
    assert_eq!(list["items"][0]["id"], id);

    let update_payload = json!({
        "name": "Bún bò Huế chay",
        "kind": "food",
        "price_min": 35000,
        "price_max": 55000,
        "tags": ["an-no"],
        "meal_times": ["noon"],
        "has_seafood": false,
        "is_spicy": false,
        "is_vegetarian": true,
        "is_soup": true,
        "maps_url": null
    });
    let (status, updated) = send_json(
        &app,
        Method::PUT,
        &format!("/api/dishes/{id}"),
        Some(update_payload),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(updated["is_vegetarian"], true);
    assert!(updated["maps_url"].is_null());

    // Xóa mềm
    let (status, _) = send_json(&app, Method::DELETE, &format!("/api/dishes/{id}"), None).await;
    assert_eq!(status, StatusCode::NO_CONTENT);

    // Ẩn khỏi GET detail, list và spin
    let (status, _) = send_json(&app, Method::GET, &format!("/api/dishes/{id}"), None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (_status, list_after) = send_json(&app, Method::GET, "/api/dishes", None).await;
    assert_eq!(list_after["total"], 0);
    let (_status, spin_after) = send_json(&app, Method::GET, "/api/spin?mode=food", None).await;
    assert_eq!(spin_after["status"], "no_match");

    // Dòng vẫn còn trong DB với deleted_at != NULL
    let (deleted_at_present,): (bool,) =
        sqlx::query_as("SELECT deleted_at IS NOT NULL FROM dishes WHERE id = $1::UUID")
            .bind(&id)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(deleted_at_present);
}
