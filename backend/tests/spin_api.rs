//! Integration tests chạy với PostgreSQL local qua biến môi trường `TEST_DATABASE_URL`.
//! Tuyệt đối KHÔNG đọc `.env` và luôn gọi `db::assert_not_supabase` để tránh chạm Supabase thật.
//!
//! Chạy:
//!   $env:TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/angi_test"
//!   cargo test --test spin_api -- --ignored --test-threads=1

use std::collections::HashMap;

use axum::body::{to_bytes, Body};
use axum::http::{Request, StatusCode};
use axum::Router;
use serde_json::Value;
use sqlx::PgPool;
use tower::ServiceExt;
use uuid::Uuid;

use an_gi_gio_backend::db;
use an_gi_gio_backend::routes;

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

    let state = routes::AppState::new(
        pool.clone(),
        routes::StorageConfig {
            supabase_url: "https://demo-project.supabase.co".into(),
            supabase_secret_key: "sb_secret_test_only".into(),
            supabase_bucket: "dish-images".into(),
        },
        an_gi_gio_backend::config::EmailConfig::default(),
        false,
    );
    let app = routes::build_router(state, "http://localhost:5173").unwrap();
    (pool, app)
}

#[allow(clippy::too_many_arguments)]
async fn insert_dish(
    pool: &PgPool,
    name: &str,
    kind: &str,
    price_min: i32,
    price_max: i32,
    meal_times: &[&str],
    tags: &[&str],
    has_seafood: bool,
    is_spicy: bool,
    is_vegetarian: bool,
    is_soup: bool,
    deleted: bool,
) -> Uuid {
    let id = Uuid::new_v4();
    let meals: Vec<String> = meal_times.iter().map(|s| (*s).to_string()).collect();

    sqlx::query(
        "INSERT INTO dishes (id, name, kind, price_min, price_max, meal_times, \
         has_seafood, is_spicy, is_vegetarian, is_soup, deleted_at) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CASE WHEN $11 THEN now() ELSE NULL END)",
    )
    .bind(id)
    .bind(name)
    .bind(kind)
    .bind(price_min)
    .bind(price_max)
    .bind(meals)
    .bind(has_seafood)
    .bind(is_spicy)
    .bind(is_vegetarian)
    .bind(is_soup)
    .bind(deleted)
    .execute(pool)
    .await
    .unwrap();

    for slug in tags {
        sqlx::query(
            "INSERT INTO dish_tags (dish_id, tag_id) \
             SELECT $1, id FROM tags WHERE slug = $2",
        )
        .bind(id)
        .bind(*slug)
        .execute(pool)
        .await
        .unwrap();
    }

    id
}

async fn get_json(app: &Router, uri: &str) -> (StatusCode, Value) {
    let req = Request::builder().uri(uri).body(Body::empty()).unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = to_bytes(resp.into_body(), 1024 * 1024).await.unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap();
    (status, json)
}

#[tokio::test]
#[ignore = "Cần TEST_DATABASE_URL trỏ Postgres local (không dùng Supabase)"]
async fn get_tags_returns_fixed_four_in_order() {
    let (_pool, app) = setup_test_app().await;
    let (status, json) = get_json(&app, "/api/tags").await;
    assert_eq!(status, StatusCode::OK);

    let slugs: Vec<&str> = json
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["slug"].as_str().unwrap())
        .collect();
    assert_eq!(slugs, vec!["hen-ho", "an-vat", "cong-vien", "an-no"]);
}

#[tokio::test]
#[ignore = "Cần TEST_DATABASE_URL trỏ Postgres local (không dùng Supabase)"]
async fn spin_filters_dietary_price_tag_meal_and_excludes_deleted() {
    let (pool, app) = setup_test_app().await;

    let target_id = insert_dish(
        &pool,
        "Phở chay hợp lệ",
        "food",
        30_000,
        50_000,
        &["morning", "noon"],
        &["an-no"],
        false,
        false,
        true,
        true,
        false,
    )
    .await;
    insert_dish(
        &pool,
        "Món hải sản",
        "food",
        30_000,
        50_000,
        &["morning"],
        &["an-no"],
        true,
        false,
        false,
        true,
        false,
    )
    .await;
    insert_dish(
        &pool,
        "Món chay cay",
        "food",
        30_000,
        50_000,
        &["morning"],
        &["an-no"],
        false,
        true,
        true,
        false,
        false,
    )
    .await;
    insert_dish(
        &pool,
        "Món chay đã xóa",
        "food",
        30_000,
        50_000,
        &["morning"],
        &["an-no"],
        false,
        false,
        true,
        false,
        true,
    )
    .await;
    insert_dish(
        &pool,
        "Món chay quá đắt",
        "food",
        90_000,
        120_000,
        &["morning"],
        &["an-no"],
        false,
        false,
        true,
        false,
        false,
    )
    .await;

    let (status, json) = get_json(
        &app,
        "/api/spin?mode=food&tag=an-no&meal=morning&min=45000&max=60000&no_seafood=true&no_spicy=true&vegetarian=true",
    )
    .await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(json["status"], "ok");
    assert_eq!(json["food"]["id"], target_id.to_string());
    assert!(json["drink"].is_null());
    assert_eq!(json["total_min"], 30_000);
    assert_eq!(json["total_max"], 50_000);
}

#[tokio::test]
#[ignore = "Cần TEST_DATABASE_URL trỏ Postgres local (không dùng Supabase)"]
async fn spin_combo_enforces_total_price_and_avoids_dead_end_food() {
    let (pool, app) = setup_test_app().await;

    // Món này nằm dưới max 80k nhưng cộng với đồ uống rẻ nhất (25k) thì vượt 80k.
    insert_dish(
        &pool,
        "Món đắt không ghép được",
        "food",
        60_000,
        75_000,
        &["noon"],
        &["an-no"],
        false,
        false,
        false,
        false,
        false,
    )
    .await;
    let valid_food = insert_dish(
        &pool,
        "Cơm vừa túi",
        "food",
        40_000,
        55_000,
        &["noon"],
        &["an-no"],
        false,
        false,
        false,
        false,
        false,
    )
    .await;
    let valid_drink = insert_dish(
        &pool,
        "Trà đá",
        "drink",
        25_000,
        30_000,
        &["noon"],
        &["an-no"],
        false,
        false,
        true,
        false,
        false,
    )
    .await;

    for _ in 0..10 {
        let (status, json) =
            get_json(&app, "/api/spin?mode=combo&tag=an-no&meal=noon&min=60000&max=80000").await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(json["status"], "ok");
        assert_eq!(json["food"]["id"], valid_food.to_string());
        assert_eq!(json["drink"]["id"], valid_drink.to_string());
        assert_eq!(json["total_min"], 65_000);
        assert_eq!(json["total_max"], 85_000);
    }

    let (status, json) =
        get_json(&app, "/api/spin?mode=combo&tag=an-no&meal=noon&min=10000&max=50000").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(json["status"], "no_match");
    assert!(json["food"].is_null());
    assert!(json["drink"].is_null());
    assert!(json["total_min"].is_null());
    assert!(json["total_max"].is_null());
}

#[tokio::test]
#[ignore = "Cần TEST_DATABASE_URL trỏ Postgres local (không dùng Supabase)"]
async fn spin_reroll_handles_other_option_only_option_and_deleted_current() {
    let (pool, app) = setup_test_app().await;

    let f1 = insert_dish(
        &pool,
        "Món 1",
        "food",
        30_000,
        40_000,
        &["evening"],
        &["an-vat"],
        false,
        false,
        true,
        false,
        false,
    )
    .await;
    let f2 = insert_dish(
        &pool,
        "Món 2",
        "food",
        30_000,
        40_000,
        &["evening"],
        &["an-vat"],
        false,
        false,
        true,
        false,
        false,
    )
    .await;
    let d1 = insert_dish(
        &pool,
        "Nước 1",
        "drink",
        20_000,
        30_000,
        &["evening"],
        &["an-vat"],
        false,
        false,
        true,
        false,
        false,
    )
    .await;

    // Combo reroll food phải đổi sang f2 và giữ d1.
    let (status, json) = get_json(
        &app,
        &format!(
            "/api/spin?mode=combo&tag=an-vat&meal=evening&min=40000&max=80000&current_food={f1}&current_drink={d1}&reroll=food"
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(json["status"], "ok");
    assert_eq!(json["food"]["id"], f2.to_string());
    assert_eq!(json["drink"]["id"], d1.to_string());

    // Combo reroll drink khi chỉ còn d1 -> only_option giữ nguyên d1 và f1.
    let (status, json) = get_json(
        &app,
        &format!(
            "/api/spin?mode=combo&tag=an-vat&meal=evening&min=40000&max=80000&current_food={f1}&current_drink={d1}&reroll=drink"
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(json["status"], "only_option");
    assert_eq!(json["food"]["id"], f1.to_string());
    assert_eq!(json["drink"]["id"], d1.to_string());

    // Xóa mềm d1 -> reroll drink trả no_match.
    sqlx::query("UPDATE dishes SET deleted_at = now() WHERE id = $1")
        .bind(d1)
        .execute(&pool)
        .await
        .unwrap();
    let (status, json) = get_json(
        &app,
        &format!("/api/spin?mode=drink&tag=an-vat&meal=evening&current_drink={d1}&reroll=drink"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(json["status"], "no_match");
}

#[tokio::test]
#[ignore = "Cần TEST_DATABASE_URL trỏ Postgres local (không dùng Supabase)"]
async fn spin_weights_favor_soup_in_rain_and_deprioritize_skipped() {
    let (pool, app) = setup_test_app().await;

    let soup_id = insert_dish(
        &pool,
        "Phở nóng",
        "food",
        40_000,
        50_000,
        &["evening"],
        &["an-no"],
        false,
        false,
        false,
        true,
        false,
    )
    .await;
    let dry_id = insert_dish(
        &pool,
        "Cơm khô",
        "food",
        40_000,
        50_000,
        &["evening"],
        &["an-no"],
        false,
        false,
        false,
        false,
        false,
    )
    .await;

    // Trời mưa: trọng số soup = 3, dry = 1 (kỳ vọng ~75% soup).
    let mut rain_counts: HashMap<String, usize> = HashMap::new();
    for _ in 0..200 {
        let (_status, json) =
            get_json(&app, "/api/spin?mode=food&tag=an-no&meal=evening&rain=true").await;
        let id = json["food"]["id"].as_str().unwrap().to_string();
        *rain_counts.entry(id).or_default() += 1;
    }
    let soup_hits = rain_counts.get(&soup_id.to_string()).copied().unwrap_or(0);
    let dry_hits = rain_counts.get(&dry_id.to_string()).copied().unwrap_or(0);
    assert!(
        soup_hits > dry_hits,
        "Trời mưa phải ưu tiên món có nước: soup={soup_hits}, dry={dry_hits}"
    );

    // Bỏ qua soup_id (không mưa): trọng số soup = 0.1, dry = 1 (kỳ vọng ~9% soup).
    let mut skip_counts: HashMap<String, usize> = HashMap::new();
    for _ in 0..200 {
        let (_status, json) = get_json(
            &app,
            &format!("/api/spin?mode=food&tag=an-no&meal=evening&skipped={soup_id}"),
        )
        .await;
        let id = json["food"]["id"].as_str().unwrap().to_string();
        *skip_counts.entry(id).or_default() += 1;
    }
    let skipped_hits = skip_counts.get(&soup_id.to_string()).copied().unwrap_or(0);
    let normal_hits = skip_counts.get(&dry_id.to_string()).copied().unwrap_or(0);
    assert!(
        normal_hits > skipped_hits * 3,
        "Món bị bỏ qua phải ra ít hơn rõ rệt: skipped={skipped_hits}, normal={normal_hits}"
    );
}

#[tokio::test]
#[ignore = "Cần TEST_DATABASE_URL trỏ Postgres local (không dùng Supabase)"]
async fn spin_filters_by_opening_hours_overlap() {
    let (pool, app) = setup_test_app().await;

    let lunch_id = insert_dish(
        &pool,
        "Cơm trưa 10h30-14h",
        "food",
        40_000,
        55_000,
        &["morning", "noon"],
        &["an-no"],
        false,
        false,
        false,
        false,
        false,
    )
    .await;
    sqlx::query("UPDATE dishes SET open_time = 630, close_time = 840 WHERE id = $1")
        .bind(lunch_id)
        .execute(&pool)
        .await
        .unwrap();

    let night_id = insert_dish(
        &pool,
        "Lẩu đêm 18h-02h",
        "food",
        120_000,
        200_000,
        &["evening", "late"],
        &["an-no"],
        false,
        false,
        false,
        true,
        false,
    )
    .await;
    sqlx::query("UPDATE dishes SET open_time = 1080, close_time = 120 WHERE id = $1")
        .bind(night_id)
        .execute(&pool)
        .await
        .unwrap();

    let (_status, noon_json) = get_json(&app, "/api/spin?mode=food&meal=noon").await;
    assert_eq!(noon_json["food"]["id"], lunch_id.to_string());

    let (_status, late_json) = get_json(&app, "/api/spin?mode=food&meal=late").await;
    assert_eq!(late_json["food"]["id"], night_id.to_string());

    // Món 06:00-17:00 giao với buổi tối nhưng lúc 18:58 (1138) đã đóng cửa -> phải bị loại.
    let closed_evening_id = insert_dish(
        &pool,
        "Bánh mì 06h-17h",
        "food",
        25_000,
        35_000,
        &["morning", "noon", "evening"],
        &["an-no"],
        false,
        false,
        false,
        false,
        false,
    )
    .await;
    sqlx::query("UPDATE dishes SET open_time = 360, close_time = 1020 WHERE id = $1")
        .bind(closed_evening_id)
        .execute(&pool)
        .await
        .unwrap();

    for _ in 0..10 {
        let (_status, ev_json) =
            get_json(&app, "/api/spin?mode=food&meal=evening&now_min=1138").await;
        assert_eq!(ev_json["food"]["id"], night_id.to_string());
    }
}
