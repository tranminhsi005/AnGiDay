use std::collections::HashMap;

use sqlx::{PgPool, QueryBuilder};
use uuid::Uuid;

use crate::models::{DishKind, MealTime};

const TAG_DEFS: [(&str, &str); 4] = [
    ("hen-ho", "Hẹn hò"),
    ("an-vat", "Ăn vặt"),
    ("cong-vien", "Đi chơi công viên"),
    ("an-no", "Ăn cơm cho no"),
];

const M: MealTime = MealTime::Morning;
const N: MealTime = MealTime::Noon;
const E: MealTime = MealTime::Evening;
const L: MealTime = MealTime::Late;

const ALL_MEALS: &[MealTime] = &[M, N, E, L];
const ALL_TAGS: &[&str] = &["hen-ho", "an-vat", "cong-vien", "an-no"];

#[derive(Debug, Clone, Copy)]
struct SeedDish {
    id: u128,
    name: &'static str,
    kind: DishKind,
    price_min: i32,
    price_max: i32,
    meal_times: &'static [MealTime],
    tags: &'static [&'static str],
    has_seafood: bool,
    is_spicy: bool,
    is_vegetarian: bool,
    is_soup: bool,
}

#[allow(clippy::too_many_arguments)]
const fn food(
    seq: u128,
    name: &'static str,
    price_min: i32,
    price_max: i32,
    meal_times: &'static [MealTime],
    tags: &'static [&'static str],
    has_seafood: bool,
    is_spicy: bool,
    is_vegetarian: bool,
    is_soup: bool,
) -> SeedDish {
    SeedDish {
        id: 0x0000_0000_0000_4000_8000_0001_0000_0000 + seq,
        name,
        kind: DishKind::Food,
        price_min,
        price_max,
        meal_times,
        tags,
        has_seafood,
        is_spicy,
        is_vegetarian,
        is_soup,
    }
}

#[allow(clippy::too_many_arguments)]
const fn drink(
    seq: u128,
    name: &'static str,
    price_min: i32,
    price_max: i32,
    meal_times: &'static [MealTime],
    tags: &'static [&'static str],
    has_seafood: bool,
    is_spicy: bool,
    is_vegetarian: bool,
) -> SeedDish {
    SeedDish {
        id: 0x0000_0000_0000_4000_8000_0002_0000_0000 + seq,
        name,
        kind: DishKind::Drink,
        price_min,
        price_max,
        meal_times,
        tags,
        has_seafood,
        is_spicy,
        is_vegetarian,
        is_soup: false,
    }
}

/// 64 món ăn + 32 đồ uống Việt Nam với UUID cố định để chạy lại seed không tạo bản trùng.
const SEED_DISHES: &[SeedDish] = &[
    // === MÓN ĂN (64 món) ===
    // Phở, bún, hủ tiếu, miến, bánh canh (món có nước)
    food(1, "Phở bò tái chín", 45_000, 75_000, ALL_MEALS, &["an-no", "hen-ho"], false, false, false, true),
    food(2, "Phở gà ta", 40_000, 65_000, &[M, N, E], &["an-no"], false, false, false, true),
    food(3, "Phở chay nấm hương", 35_000, 55_000, ALL_MEALS, ALL_TAGS, false, false, true, true),
    food(4, "Bún bò Huế", 45_000, 75_000, ALL_MEALS, &["an-no", "hen-ho"], false, true, false, true),
    food(5, "Bún Huế chay", 35_000, 55_000, ALL_MEALS, &["an-no", "hen-ho"], false, true, true, true),
    food(6, "Hủ tiếu Nam Vang", 40_000, 70_000, ALL_MEALS, &["an-no", "hen-ho"], true, false, false, true),
    food(7, "Hủ tiếu chay", 30_000, 50_000, ALL_MEALS, ALL_TAGS, false, false, true, true),
    food(8, "Bánh canh cua", 45_000, 85_000, &[M, N, E, L], &["an-no", "hen-ho"], true, false, false, true),
    food(9, "Bánh canh nấm chay", 30_000, 50_000, ALL_MEALS, &["an-no", "an-vat", "cong-vien"], false, false, true, true),
    food(10, "Bún riêu cua đồng", 35_000, 60_000, &[M, N, E], &["an-no", "an-vat"], true, false, false, true),
    food(11, "Bún riêu chay đậu hũ", 30_000, 50_000, &[M, N, E, L], &["an-no", "hen-ho", "cong-vien"], false, false, true, true),
    food(12, "Bún cá rô đồng", 35_000, 55_000, &[M, N, E], &["an-no"], true, false, false, true),
    food(13, "Bún mắm miền Tây", 50_000, 80_000, &[N, E], &["an-no", "hen-ho"], true, true, false, true),
    food(14, "Miến gà ta măng khô", 35_000, 60_000, ALL_MEALS, &["an-no"], false, false, false, true),
    food(15, "Mì hoành thánh tôm thịt", 40_000, 70_000, &[M, N, E, L], &["an-no", "hen-ho"], true, false, false, true),
    food(16, "Bánh đa cua Hải Phòng", 35_000, 65_000, &[M, N, E], &["an-no"], true, false, false, true),
    food(17, "Cháo sườn quẩy nóng", 25_000, 45_000, ALL_MEALS, &["an-vat", "cong-vien", "an-no"], false, false, false, true),
    food(18, "Cháo lòng miền Bắc", 30_000, 55_000, &[M, L], &["an-no"], false, false, false, true),
    food(19, "Cháo nấm đậu xanh chay", 25_000, 45_000, ALL_MEALS, ALL_TAGS, false, false, true, true),
    food(20, "Súp cua trứng bắc thảo", 25_000, 45_000, ALL_MEALS, &["an-vat", "cong-vien"], true, false, false, true),
    food(21, "Súp nấm ngô non chay", 25_000, 40_000, ALL_MEALS, ALL_TAGS, false, false, true, true),
    food(22, "Mì cay hải sản", 55_000, 85_000, &[N, E, L], &["hen-ho", "an-no", "an-vat"], true, true, false, true),
    food(23, "Lẩu Thái hải sản", 180_000, 320_000, &[E, L], &["hen-ho", "an-no"], true, true, false, true),
    food(24, "Lẩu gà lá é", 180_000, 290_000, &[N, E, L], &["hen-ho", "an-no"], false, true, false, true),
    food(25, "Lẩu nấm chay", 160_000, 260_000, &[N, E, L], &["hen-ho", "an-no"], false, false, true, true),

    // Cơm, xôi, bánh mì, bún khô (no lâu)
    food(26, "Cơm tấm sườn bì chả", 40_000, 70_000, &[M, N, E, L], &["an-no"], false, false, false, false),
    food(27, "Cơm gà Hội An", 40_000, 65_000, &[N, E], &["an-no", "hen-ho"], false, false, false, false),
    food(28, "Cơm chiên dương châu", 35_000, 60_000, &[N, E, L], &["an-no"], true, false, false, false),
    food(29, "Cơm niêu cá kho tộ", 65_000, 130_000, &[N, E], &["an-no", "hen-ho"], true, false, false, false),
    food(30, "Cơm chay thập cẩm", 30_000, 50_000, &[M, N, E], &["an-no"], false, false, true, false),
    food(31, "Cơm bò lúc lắc", 55_000, 95_000, &[N, E], &["an-no", "hen-ho"], false, false, false, false),
    food(32, "Cơm đậu hũ sốt cà chay", 30_000, 45_000, &[M, N, E], &["an-no"], false, false, true, false),
    food(33, "Cơm sườn nướng mật ong", 40_000, 65_000, &[N, E, L], &["an-no"], false, false, false, false),
    food(34, "Bánh mì ốp la pate", 20_000, 35_000, &[M, N, E, L], &["an-no", "cong-vien", "an-vat"], false, false, false, false),
    food(35, "Bánh mì thịt nướng", 25_000, 40_000, ALL_MEALS, &["an-no", "cong-vien", "an-vat"], false, false, false, false),
    food(36, "Bánh mì chảo thập cẩm", 40_000, 65_000, &[M, N, E], &["an-no", "hen-ho"], false, false, false, false),
    food(37, "Bánh mì chay bì nấm", 20_000, 35_000, ALL_MEALS, &["an-no", "cong-vien", "an-vat"], false, false, true, false),
    food(38, "Xôi xéo chả lụa", 20_000, 35_000, &[M, L], &["an-no", "cong-vien"], false, false, false, false),
    food(39, "Xôi mặn thập cẩm", 25_000, 45_000, &[M, E, L], &["an-no", "cong-vien"], true, false, false, false),
    food(40, "Xôi gấc đậu xanh chay", 15_000, 30_000, &[M, N, E], &["an-no", "cong-vien", "an-vat"], false, false, true, false),
    food(41, "Bún thịt nướng chả giò", 35_000, 60_000, &[N, E], &["an-no", "hen-ho"], false, false, false, false),
    food(42, "Bún chả Hà Nội", 40_000, 70_000, &[N, E], &["an-no", "hen-ho"], false, false, false, false),
    food(43, "Bún đậu mắm tôm", 45_000, 80_000, &[N, E], &["an-no", "hen-ho"], true, false, false, false),
    food(44, "Mì xào bò cải thìa", 40_000, 70_000, &[N, E, L], &["an-no"], false, false, false, false),
    food(45, "Bún xào nấm chay", 30_000, 50_000, &[M, N, E], &["an-no", "cong-vien"], false, false, true, false),

    // Ăn vặt, công viên, hẹn hò
    food(46, "Gỏi cuốn tôm thịt", 25_000, 45_000, ALL_MEALS, &["an-vat", "cong-vien", "hen-ho"], true, false, false, false),
    food(47, "Gỏi cuốn chay ngũ sắc", 20_000, 35_000, ALL_MEALS, &["an-vat", "cong-vien", "hen-ho"], false, false, true, false),
    food(48, "Bánh tráng trộn", 20_000, 35_000, &[N, E, L], &["an-vat", "cong-vien"], true, true, false, false),
    food(49, "Bánh tráng nướng Đà Lạt", 20_000, 35_000, &[E, L], &["an-vat", "cong-vien", "hen-ho"], true, true, false, false),
    food(50, "Bánh xèo miền Tây", 40_000, 80_000, &[N, E], &["an-vat", "hen-ho", "an-no"], true, false, false, false),
    food(51, "Bánh khọt Vũng Tàu", 40_000, 75_000, &[N, E], &["an-vat", "hen-ho"], true, false, false, false),
    food(52, "Bánh bèo chén miền Trung", 25_000, 45_000, &[M, N, E], &["an-vat", "hen-ho"], true, false, false, false),
    food(53, "Bánh bột lọc tôm thịt", 25_000, 45_000, &[N, E, L], &["an-vat", "cong-vien"], true, true, false, false),
    food(54, "Há cảo hấp xì dầu", 25_000, 50_000, &[M, N, E, L], &["an-vat", "cong-vien"], true, false, false, false),
    food(55, "Nem nướng Nha Trang", 45_000, 75_000, &[N, E], &["hen-ho", "an-vat", "an-no"], false, false, false, false),
    food(56, "Nem chua rán Hà Nội", 30_000, 55_000, &[E, L], &["an-vat", "cong-vien"], false, false, false, false),
    food(57, "Khoai tây lắc phô mai", 20_000, 40_000, &[N, E, L], &["an-vat", "cong-vien", "hen-ho"], false, false, true, false),
    food(58, "Cá viên chiên thập cẩm", 25_000, 50_000, &[E, L], &["an-vat", "cong-vien"], true, true, false, false),
    food(59, "Chuối nếp nướng nước cốt dừa", 20_000, 35_000, &[N, E, L], &["an-vat", "cong-vien", "hen-ho"], false, false, true, false),
    food(60, "Chân gà sả tắc", 35_000, 65_000, &[E, L], &["an-vat", "cong-vien"], false, true, false, false),
    food(61, "Ốc hương xào bơ tỏi", 80_000, 150_000, &[E, L], &["hen-ho", "an-vat"], true, true, false, false),
    food(62, "Gà rán sốt cay Hàn Quốc", 60_000, 120_000, &[N, E, L], &["hen-ho", "an-vat", "an-no"], false, true, false, false),
    food(63, "Mì Ý sốt kem nấm", 65_000, 130_000, &[N, E], &["hen-ho", "an-no"], false, false, true, false),
    food(64, "Đậu hũ chiên giòn mắm hành", 25_000, 45_000, ALL_MEALS, ALL_TAGS, false, false, true, false),

    // === ĐỒ UỐNG (32 món, is_soup luôn = false) ===
    drink(1, "Cà phê sữa đá", 20_000, 45_000, ALL_MEALS, ALL_TAGS, false, false, true),
    drink(2, "Cà phê đen đá", 18_000, 40_000, ALL_MEALS, ALL_TAGS, false, false, true),
    drink(3, "Bạc xỉu đá", 25_000, 48_000, &[M, N, E], &["hen-ho", "an-vat", "cong-vien"], false, false, true),
    drink(4, "Cà phê muối Huế", 28_000, 50_000, &[M, N, E], &["hen-ho", "an-vat", "cong-vien"], false, false, true),
    drink(5, "Cà phê trứng Hà Nội", 35_000, 60_000, &[M, E, L], &["hen-ho", "an-vat"], false, false, true),
    drink(6, "Trà đá vỉa hè", 5_000, 10_000, ALL_MEALS, &["an-no", "an-vat", "cong-vien"], false, false, true),
    drink(7, "Trà đào cam sả", 30_000, 55_000, ALL_MEALS, ALL_TAGS, false, false, true),
    drink(8, "Trà vải hoa hồng", 30_000, 55_000, &[N, E], &["hen-ho", "an-vat", "cong-vien"], false, false, true),
    drink(9, "Trà chanh giã tay", 20_000, 35_000, ALL_MEALS, &["an-vat", "cong-vien", "an-no"], false, false, true),
    drink(10, "Trà tắc xí muội", 15_000, 30_000, ALL_MEALS, &["an-vat", "cong-vien", "an-no"], false, false, true),
    drink(11, "Trà sữa trân châu đường đen", 30_000, 60_000, &[N, E, L], &["hen-ho", "an-vat", "cong-vien"], false, false, true),
    drink(12, "Trà sữa ô long nướng", 32_000, 60_000, &[N, E, L], &["hen-ho", "an-vat"], false, false, true),
    drink(13, "Matcha latte đá", 35_000, 65_000, &[M, N, E], &["hen-ho", "an-vat", "cong-vien"], false, false, true),
    drink(14, "Sữa tươi trân châu đường đen", 30_000, 55_000, &[N, E, L], &["an-vat", "cong-vien", "hen-ho"], false, false, true),
    drink(15, "Nước mía tắc", 10_000, 20_000, &[M, N, E], &["an-vat", "cong-vien", "an-no"], false, false, true),
    drink(16, "Nước dừa tươi", 20_000, 40_000, &[M, N, E], &["cong-vien", "an-vat", "an-no"], false, false, true),
    drink(17, "Sinh tố bơ", 30_000, 55_000, &[N, E, L], &["hen-ho", "an-vat", "cong-vien"], false, false, true),
    drink(18, "Sinh tố xoài", 28_000, 50_000, &[N, E], &["an-vat", "cong-vien", "hen-ho"], false, false, true),
    drink(19, "Nước ép cam tươi", 25_000, 45_000, &[M, N, E], ALL_TAGS, false, false, true),
    drink(20, "Nước ép dưa hấu", 22_000, 40_000, &[M, N, E], &["cong-vien", "an-vat", "an-no"], false, false, true),
    drink(21, "Nước ép ổi hồng", 25_000, 45_000, &[M, N, E], &["cong-vien", "an-vat", "hen-ho"], false, false, true),
    drink(22, "Rau má đậu xanh cốt dừa", 18_000, 35_000, &[M, N, E], &["cong-vien", "an-vat", "an-no"], false, false, true),
    drink(23, "Sữa đậu nành nóng", 10_000, 20_000, &[M, E, L], ALL_TAGS, false, false, true),
    drink(24, "Sữa bắp tươi", 15_000, 25_000, &[M, E, L], &["an-vat", "cong-vien", "an-no"], false, false, true),
    drink(25, "Nước sâm bí đao", 12_000, 25_000, &[N, E, L], &["an-no", "an-vat", "cong-vien"], false, false, true),
    drink(26, "Cacao nóng", 28_000, 50_000, &[M, E, L], &["hen-ho", "an-vat"], false, false, true),
    drink(27, "Trà gừng mật ong nóng", 25_000, 45_000, ALL_MEALS, ALL_TAGS, false, true, true),
    drink(28, "Soda chanh dây", 28_000, 48_000, &[N, E, L], &["hen-ho", "cong-vien", "an-vat"], false, false, true),
    drink(29, "Soda việt quất bạc hà", 30_000, 55_000, &[N, E, L], &["hen-ho", "cong-vien"], false, false, true),
    drink(30, "Nước yến ngân nhĩ", 20_000, 38_000, &[M, E, L], &["an-no", "hen-ho"], false, false, true),
    drink(31, "Chanh sả gừng tắc nóng", 25_000, 42_000, &[M, E, L], &["cong-vien", "an-vat", "hen-ho"], false, true, true),
    drink(32, "Kombucha chanh dây", 35_000, 60_000, &[M, N, E], &["hen-ho", "cong-vien"], false, false, true),
];

#[derive(Debug, Clone, Copy)]
pub struct SeedSummary {
    pub total_defined: usize,
    pub dishes_inserted: u64,
    pub dish_tags_inserted: u64,
}

/// Seed dữ liệu mẫu idempotent bằng 1 transaction và batch insert (tối ưu độ trễ khi kết nối Supabase từ xa).
pub async fn run_seed(pool: &PgPool) -> Result<SeedSummary, sqlx::Error> {
    let mut tx = pool.begin().await?;

    for (slug, name) in TAG_DEFS {
        sqlx::query("INSERT INTO tags (slug, name) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING")
            .bind(slug)
            .bind(name)
            .execute(&mut *tx)
            .await?;
    }

    let tag_rows: Vec<(Uuid, String)> = sqlx::query_as("SELECT id, slug FROM tags")
        .fetch_all(&mut *tx)
        .await?;
    let tag_ids: HashMap<String, Uuid> = tag_rows.into_iter().map(|(id, slug)| (slug, id)).collect();

    let mut dishes_qb = QueryBuilder::new(
        "INSERT INTO dishes (id, name, kind, price_min, price_max, meal_times, has_seafood, is_spicy, is_vegetarian, is_soup) ",
    );
    dishes_qb.push_values(SEED_DISHES, |mut b, d| {
        let meal_times: Vec<&str> = d.meal_times.iter().map(|m| m.as_str()).collect();
        b.push_bind(Uuid::from_u128(d.id))
            .push_bind(d.name)
            .push_bind(d.kind.as_str())
            .push_bind(d.price_min)
            .push_bind(d.price_max)
            .push_bind(meal_times)
            .push_bind(d.has_seafood)
            .push_bind(d.is_spicy)
            .push_bind(d.is_vegetarian)
            .push_bind(d.is_soup);
    });
    dishes_qb.push(" ON CONFLICT (id) DO NOTHING");
    let dishes_inserted = dishes_qb.build().execute(&mut *tx).await?.rows_affected();

    let mut links: Vec<(Uuid, Uuid)> = Vec::new();
    for d in SEED_DISHES {
        let dish_id = Uuid::from_u128(d.id);
        for slug in d.tags {
            let tag_id = *tag_ids
                .get(*slug)
                .ok_or_else(|| sqlx::Error::Protocol(format!("Thiếu tag slug trong DB: {slug}")))?;
            links.push((dish_id, tag_id));
        }
    }

    let mut links_qb = QueryBuilder::new("INSERT INTO dish_tags (dish_id, tag_id) ");
    links_qb.push_values(links, |mut b, (dish_id, tag_id)| {
        b.push_bind(dish_id).push_bind(tag_id);
    });
    links_qb.push(" ON CONFLICT (dish_id, tag_id) DO NOTHING");
    let dish_tags_inserted = links_qb.build().execute(&mut *tx).await?.rows_affected();

    tx.commit().await?;

    Ok(SeedSummary {
        total_defined: SEED_DISHES.len(),
        dishes_inserted,
        dish_tags_inserted,
    })
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;

    #[test]
    fn seed_meets_minimum_counts() {
        let foods = SEED_DISHES.iter().filter(|d| d.kind == DishKind::Food).count();
        let drinks = SEED_DISHES.iter().filter(|d| d.kind == DishKind::Drink).count();
        assert!(foods >= 60, "Cần >= 60 món ăn, hiện có {foods}");
        assert!(drinks >= 30, "Cần >= 30 đồ uống, hiện có {drinks}");
    }

    #[test]
    fn seed_items_have_valid_unique_fields() {
        let mut ids = HashSet::new();
        let mut names = HashSet::new();
        let valid_tags: HashSet<&str> = TAG_DEFS.iter().map(|(slug, _)| *slug).collect();

        for d in SEED_DISHES {
            assert!(ids.insert(d.id), "Trùng UUID seed: {}", d.name);
            assert!(names.insert(d.name), "Trùng tên món seed: {}", d.name);

            let trimmed = d.name.trim();
            assert_eq!(d.name, trimmed, "Tên chưa trim: {:?}", d.name);
            let char_len = trimmed.chars().count();
            assert!((1..=100).contains(&char_len), "Tên sai độ dài: {}", d.name);

            assert!(d.price_min > 0, "price_min phải > 0: {}", d.name);
            assert!(d.price_min <= d.price_max, "price_min > price_max: {}", d.name);
            assert!(d.price_max <= 100_000_000, "price_max vượt giới hạn: {}", d.name);

            assert!(!d.meal_times.is_empty(), "meal_times rỗng: {}", d.name);
            let mut meal_set = HashSet::new();
            for m in d.meal_times {
                assert!(meal_set.insert(*m), "Trùng meal_time ở món {}", d.name);
            }

            assert!(!d.tags.is_empty(), "tags rỗng: {}", d.name);
            let mut tag_set = HashSet::new();
            for t in d.tags {
                assert!(valid_tags.contains(t), "Tag không hợp lệ {t} ở món {}", d.name);
                assert!(tag_set.insert(*t), "Trùng tag {t} ở món {}", d.name);
            }

            assert!(
                !(d.is_vegetarian && d.has_seafood),
                "Không được vừa chay vừa hải sản: {}",
                d.name
            );
            if d.kind == DishKind::Drink {
                assert!(!d.is_soup, "Đồ uống không được là món có nước: {}", d.name);
            }
        }
    }

    #[test]
    fn seed_covers_every_tag_and_meal_time_cell() {
        for (slug, _) in TAG_DEFS {
            for meal in MealTime::ALL {
                let matching: Vec<&SeedDish> = SEED_DISHES
                    .iter()
                    .filter(|d| d.tags.contains(&slug) && d.meal_times.contains(&meal))
                    .collect();

                let foods: Vec<&&SeedDish> =
                    matching.iter().filter(|d| d.kind == DishKind::Food).collect();
                let drinks: Vec<&&SeedDish> =
                    matching.iter().filter(|d| d.kind == DishKind::Drink).collect();

                let ctx = format!("tag={slug}, meal={}", meal.as_str());
                assert!(foods.len() >= 3, "Thiếu món ăn ({ctx}): {}", foods.len());
                assert!(drinks.len() >= 3, "Thiếu đồ uống ({ctx}): {}", drinks.len());
                assert!(
                    foods.iter().any(|d| d.is_vegetarian),
                    "Thiếu món ăn chay ({ctx})"
                );
                assert!(
                    drinks.iter().any(|d| d.is_vegetarian),
                    "Thiếu đồ uống chay ({ctx})"
                );
                assert!(
                    foods.iter().any(|d| !d.is_spicy),
                    "Thiếu món ăn không cay ({ctx})"
                );
                assert!(
                    foods.iter().any(|d| !d.has_seafood),
                    "Thiếu món ăn không hải sản ({ctx})"
                );
                assert!(
                    foods.iter().any(|d| d.is_soup),
                    "Thiếu món ăn có nước ({ctx})"
                );
            }
        }
    }
}
