use std::time::Duration;

use sqlx::postgres::PgPoolOptions;
use sqlx::PgPool;

pub async fn create_pool(database_url: &str) -> Result<PgPool, sqlx::Error> {
    PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(10))
        .connect(database_url)
        .await
}

pub async fn run_migrations(pool: &PgPool) -> Result<(), sqlx::migrate::MigrateError> {
    sqlx::migrate!("./migrations").run(pool).await
}

pub fn is_supabase_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    lower.contains("supabase.co") || lower.contains("supabase.com")
}

/// Ngăn chặn tuyệt đối việc chạy test tự động hoặc xóa dữ liệu trên DB Supabase thật.
pub fn assert_not_supabase(url: &str) {
    assert!(
        !is_supabase_url(url),
        "Từ chối chạy test trên database Supabase thật!"
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_supabase_urls() {
        assert!(is_supabase_url(
            "postgresql://postgres.abc:pw@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
        ));
        assert!(is_supabase_url(
            "postgresql://postgres:pw@db.xyz.supabase.co:5432/postgres"
        ));
        assert!(is_supabase_url("https://XYZ.SUPABASE.CO/storage/v1"));
        assert!(!is_supabase_url(
            "postgresql://postgres:postgres@localhost:5432/angi_test"
        ));
    }

    #[test]
    #[should_panic(expected = "Supabase")]
    fn assert_not_supabase_panics_on_supabase_host() {
        assert_not_supabase("postgresql://postgres:pw@aws-0.pooler.supabase.com:5432/postgres");
    }

    #[test]
    fn migration_enables_rls_without_policies_and_seeds_fixed_tags() {
        let sql = include_str!("../migrations/0001_init.sql");
        let upper = sql.to_ascii_uppercase();

        assert!(upper.contains("ALTER TABLE DISHES ENABLE ROW LEVEL SECURITY;"));
        assert!(upper.contains("ALTER TABLE TAGS ENABLE ROW LEVEL SECURITY;"));
        assert!(upper.contains("ALTER TABLE DISH_TAGS ENABLE ROW LEVEL SECURITY;"));
        assert!(
            !upper.contains("CREATE POLICY"),
            "Không được tạo policy RLS trên các bảng"
        );

        for slug in ["'hen-ho'", "'an-vat'", "'cong-vien'", "'an-no'"] {
            assert!(sql.contains(slug), "Thiếu tag cố định {slug} trong migration");
        }
    }
}
