use std::collections::HashSet;

use serde::Deserialize;
use url::Url;
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{meal_times_from_opening_hours, DishKind, MealTime, VALID_TAG_SLUGS};

pub const MAX_IMAGE_BYTES: usize = 20 * 1024 * 1024;
pub const MAX_DISH_PRICE: i32 = 100_000_000;
pub const MAX_NAME_CHARS: usize = 100;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DetectedImage {
    pub ext: &'static str,
    pub content_type: &'static str,
}

/// Kiểm tra magic bytes thật của file ảnh thay vì tin đuôi file hoặc header Content-Type.
pub fn detect_image_magic(bytes: &[u8]) -> Option<DetectedImage> {
    if bytes.len() >= 3 && bytes[0..3] == [0xFF, 0xD8, 0xFF] {
        return Some(DetectedImage {
            ext: "jpg",
            content_type: "image/jpeg",
        });
    }
    if bytes.len() >= 8 && bytes[0..8] == [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] {
        return Some(DetectedImage {
            ext: "png",
            content_type: "image/png",
        });
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some(DetectedImage {
            ext: "webp",
            content_type: "image/webp",
        });
    }
    None
}

/// Kiểm tra link Google Maps bằng thư viện URL (mục 9).
pub fn validate_maps_url(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    let parsed = Url::parse(trimmed)
        .map_err(|_| AppError::bad_request("Link Google Maps không đúng định dạng URL."))?;

    if parsed.scheme() != "https" {
        return Err(AppError::bad_request("Link Google Maps phải dùng https://."));
    }
    if parsed.port().is_some() || !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(AppError::bad_request("Link Google Maps không hợp lệ."));
    }

    let Some(host) = parsed.host_str() else {
        return Err(AppError::bad_request("Link Google Maps thiếu tên miền."));
    };
    let path = parsed.path();
    let is_maps_path = path == "/maps" || path.starts_with("/maps/");

    let allowed = match host {
        "maps.app.goo.gl" | "maps.google.com" => true,
        "google.com" | "www.google.com" | "google.com.vn" | "www.google.com.vn" | "goo.gl" => {
            is_maps_path
        }
        _ => false,
    };

    if !allowed {
        return Err(AppError::bad_request(
            "Chỉ chấp nhận link Google Maps hợp lệ (maps.app.goo.gl, maps.google.com, google.com/maps, google.com.vn/maps, goo.gl/maps).",
        ));
    }

    Ok(parsed.to_string())
}

/// Chỉ chấp nhận `image_url` nằm đúng trong bucket Supabase Storage đã cấu hình (mục 8).
pub fn validate_bucket_image_url(
    raw: &str,
    supabase_url: &str,
    bucket: &str,
) -> Result<String, AppError> {
    let trimmed = raw.trim();
    let img = Url::parse(trimmed)
        .map_err(|_| AppError::bad_request("Đường dẫn ảnh không đúng định dạng URL."))?;
    let base = Url::parse(supabase_url.trim().trim_end_matches('/'))
        .map_err(|_| AppError::Internal)?;

    if img.scheme() != base.scheme()
        || img.host_str() != base.host_str()
        || img.port_or_known_default() != base.port_or_known_default()
        || !img.username().is_empty()
        || img.password().is_some()
        || img.query().is_some()
        || img.fragment().is_some()
    {
        return Err(AppError::bad_request(
            "Ảnh phải được tải lên bucket của hệ thống.",
        ));
    }

    let prefix = format!("/storage/v1/object/public/{bucket}/");
    let Some(filename) = img.path().strip_prefix(&prefix) else {
        return Err(AppError::bad_request(
            "Ảnh phải thuộc đúng bucket lưu trữ đã cấu hình.",
        ));
    };

    if filename.contains('/') || filename.contains('\\') || filename.contains("..") {
        return Err(AppError::bad_request("Tên file ảnh không hợp lệ."));
    }

    let Some((stem, ext)) = filename.rsplit_once('.') else {
        return Err(AppError::bad_request("Tên file ảnh không hợp lệ."));
    };
    if !matches!(ext, "jpg" | "png" | "webp") || Uuid::parse_str(stem).is_err() {
        return Err(AppError::bad_request(
            "Ảnh phải do máy chủ tải lên (định dạng UUID jpg/png/webp).",
        ));
    }

    Ok(img.to_string())
}

/// Parse giờ định dạng `HH:MM` (00:00..=23:59) thành số phút từ 00:00.
pub fn parse_hhmm_minutes(raw: &str) -> Result<i16, AppError> {
    let trimmed = raw.trim();
    let Some((hh, mm)) = trimmed.split_once(':') else {
        return Err(AppError::bad_request(
            "Giờ phải theo định dạng HH:MM (ví dụ 07:30).",
        ));
    };
    if hh.len() != 2 || mm.len() != 2 || !hh.bytes().all(|b| b.is_ascii_digit()) || !mm.bytes().all(|b| b.is_ascii_digit()) {
        return Err(AppError::bad_request(
            "Giờ phải theo định dạng HH:MM (ví dụ 07:30).",
        ));
    }
    let hour: i16 = hh
        .parse()
        .map_err(|_| AppError::bad_request("Giờ không hợp lệ."))?;
    let minute: i16 = mm
        .parse()
        .map_err(|_| AppError::bad_request("Phút không hợp lệ."))?;
    if !(0..=23).contains(&hour) || !(0..=59).contains(&minute) {
        return Err(AppError::bad_request(
            "Giờ phải nằm trong khoảng 00:00 đến 23:59.",
        ));
    }
    Ok(hour * 60 + minute)
}

#[derive(Debug, Clone, Deserialize)]
pub struct DishPayload {
    pub name: Option<String>,
    pub kind: Option<String>,
    pub price_min: Option<i64>,
    pub price_max: Option<i64>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub meal_times: Vec<String>,
    pub has_seafood: Option<bool>,
    pub is_spicy: Option<bool>,
    pub is_vegetarian: Option<bool>,
    pub is_soup: Option<bool>,
    pub image_url: Option<String>,
    pub maps_url: Option<String>,
    pub open_time: Option<String>,
    pub close_time: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidatedDish {
    pub name: String,
    pub kind: DishKind,
    pub price_min: i32,
    pub price_max: i32,
    pub tags: Vec<String>,
    pub meal_times: Vec<MealTime>,
    pub has_seafood: bool,
    pub is_spicy: bool,
    pub is_vegetarian: bool,
    pub is_soup: bool,
    pub image_url: Option<String>,
    pub maps_url: Option<String>,
    pub open_time: Option<i16>,
    pub close_time: Option<i16>,
}

pub fn validate_dish_payload(
    payload: DishPayload,
    supabase_url: &str,
    bucket: &str,
) -> Result<ValidatedDish, AppError> {
    let name = payload.name.unwrap_or_default().trim().to_string();
    let name_len = name.chars().count();
    if name_len == 0 || name_len > MAX_NAME_CHARS {
        return Err(AppError::bad_request(
            "Tên món phải từ 1 đến 100 ký tự.",
        ));
    }

    let kind_raw = payload.kind.unwrap_or_default();
    let kind = DishKind::parse(kind_raw.trim())
        .ok_or_else(|| AppError::bad_request("Loại món phải là 'food' hoặc 'drink'."))?;

    let price_min_raw = payload
        .price_min
        .ok_or_else(|| AppError::bad_request("Vui lòng nhập giá thấp nhất."))?;
    let price_max_raw = payload
        .price_max
        .ok_or_else(|| AppError::bad_request("Vui lòng nhập giá cao nhất."))?;

    if price_min_raw <= 0
        || price_max_raw <= 0
        || price_min_raw > price_max_raw
        || price_max_raw > i64::from(MAX_DISH_PRICE)
    {
        return Err(AppError::bad_request(
            "Giá phải là số nguyên dương với 0 < giá thấp nhất <= giá cao nhất <= 100.000.000đ.",
        ));
    }

    let price_min = price_min_raw as i32;
    let price_max = price_max_raw as i32;

    let mut seen_tags = HashSet::new();
    let mut tags = Vec::new();
    for raw in payload.tags {
        let slug = raw.trim();
        if slug.is_empty() {
            continue;
        }
        if !VALID_TAG_SLUGS.contains(&slug) {
            return Err(AppError::bad_request(format!("Dịp không hợp lệ: {slug}.")));
        }
        if seen_tags.insert(slug.to_string()) {
            tags.push(slug.to_string());
        }
    }
    if tags.is_empty() {
        return Err(AppError::bad_request("Vui lòng chọn ít nhất 1 dịp."));
    }

    let open_raw = payload
        .open_time
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let close_raw = payload
        .close_time
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let (open_time, close_time, meal_times) = match (open_raw, close_raw) {
        (None, None) => {
            let mut seen_meals = HashSet::new();
            let mut meals = Vec::new();
            for raw in payload.meal_times {
                let trimmed = raw.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let meal = MealTime::parse(trimmed).ok_or_else(|| {
                    AppError::bad_request(format!("Buổi không hợp lệ: {trimmed}."))
                })?;
                if seen_meals.insert(meal) {
                    meals.push(meal);
                }
            }
            if meals.is_empty() {
                return Err(AppError::bad_request("Vui lòng chọn ít nhất 1 buổi."));
            }
            (None, None, meals)
        }
        (Some(open_str), Some(close_str)) => {
            let open_min = parse_hhmm_minutes(open_str)?;
            let close_min = parse_hhmm_minutes(close_str)?;
            if open_min == close_min {
                return Err(AppError::bad_request(
                    "Giờ mở cửa và giờ đóng cửa không được trùng nhau (nếu mở cả ngày hãy chọn 00:00 đến 23:59).",
                ));
            }
            let derived = meal_times_from_opening_hours(open_min, close_min);
            (Some(open_min), Some(close_min), derived)
        }
        _ => {
            return Err(AppError::bad_request(
                "Vui lòng nhập đủ cả giờ mở cửa và giờ đóng cửa.",
            ));
        }
    };

    let has_seafood = payload
        .has_seafood
        .ok_or_else(|| AppError::bad_request("Vui lòng chọn Có/Không cho mục 'Có hải sản'."))?;
    let is_spicy = payload
        .is_spicy
        .ok_or_else(|| AppError::bad_request("Vui lòng chọn Có/Không cho mục 'Cay'."))?;
    let is_vegetarian = payload
        .is_vegetarian
        .ok_or_else(|| AppError::bad_request("Vui lòng chọn Có/Không cho mục 'Chay'."))?;

    if is_vegetarian && has_seafood {
        return Err(AppError::bad_request(
            "Một món không thể vừa là món chay vừa có hải sản.",
        ));
    }

    let is_soup = match kind {
        DishKind::Food => payload
            .is_soup
            .ok_or_else(|| AppError::bad_request("Vui lòng chọn Có/Không cho mục 'Món có nước'."))?,
        DishKind::Drink => {
            if payload.is_soup == Some(true) {
                return Err(AppError::bad_request(
                    "Đồ uống không thể là món có nước.",
                ));
            }
            false
        }
    };

    let image_url = match payload.image_url.as_deref().map(str::trim) {
        None | Some("") => None,
        Some(raw) => Some(validate_bucket_image_url(raw, supabase_url, bucket)?),
    };

    let maps_url = match payload.maps_url.as_deref().map(str::trim) {
        None | Some("") => None,
        Some(raw) => Some(validate_maps_url(raw)?),
    };

    Ok(ValidatedDish {
        name,
        kind,
        price_min,
        price_max,
        tags,
        meal_times,
        has_seafood,
        is_spicy,
        is_vegetarian,
        is_soup,
        image_url,
        maps_url,
        open_time,
        close_time,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const TEST_SUPABASE: &str = "https://demo-project.supabase.co";
    const TEST_BUCKET: &str = "dish-images";

    fn valid_food_payload() -> DishPayload {
        DishPayload {
            name: Some("  Phở bò tái  ".into()),
            kind: Some("food".into()),
            price_min: Some(40_000),
            price_max: Some(60_000),
            tags: vec!["an-no".into(), "an-no".into()],
            meal_times: vec!["morning".into(), "noon".into()],
            has_seafood: Some(false),
            is_spicy: Some(false),
            is_vegetarian: Some(false),
            is_soup: Some(true),
            image_url: None,
            maps_url: None,
            open_time: None,
            close_time: None,
        }
    }

    #[test]
    fn detect_image_magic_accepts_real_signatures_and_rejects_fake() {
        assert_eq!(
            detect_image_magic(&[0xFF, 0xD8, 0xFF, 0xE0]),
            Some(DetectedImage {
                ext: "jpg",
                content_type: "image/jpeg"
            })
        );
        assert_eq!(
            detect_image_magic(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00]),
            Some(DetectedImage {
                ext: "png",
                content_type: "image/png"
            })
        );
        assert_eq!(
            detect_image_magic(b"RIFF\x12\x34\x56\x78WEBPVP8 "),
            Some(DetectedImage {
                ext: "webp",
                content_type: "image/webp"
            })
        );
        assert_eq!(detect_image_magic(b"<svg></svg>"), None);
        assert_eq!(detect_image_magic(b"GIF89a"), None);
        assert_eq!(detect_image_magic(&[0xFF, 0xD8]), None);
    }

    #[test]
    fn validate_maps_url_enforces_exact_allowlist() {
        let valid = [
            "https://maps.app.goo.gl/abc123",
            "https://maps.google.com/?q=pho",
            "https://google.com/maps/place/test",
            "https://www.google.com/maps?q=10.7,106.6",
            "https://google.com.vn/maps",
            "https://www.google.com.vn/maps/search/com+tam",
            "https://goo.gl/maps/xyz",
        ];
        for url in valid {
            assert!(validate_maps_url(url).is_ok(), "nên hợp lệ: {url}");
        }

        let invalid = [
            "http://maps.app.goo.gl/abc123",
            "https://maps.google.com.evil.com/",
            "https://www.google.com/search?q=maps",
            "https://www.google.com/mapsfoo",
            "https://goo.gl/abc123",
            "https://evil.com/maps",
            "https://user:pass@maps.app.goo.gl/abc",
            "https://maps.app.goo.gl:8443/abc",
            "javascript:alert(1)",
        ];
        for url in invalid {
            assert!(validate_maps_url(url).is_err(), "phải bị từ chối: {url}");
        }
    }

    #[test]
    fn validate_bucket_image_url_checks_origin_bucket_and_uuid_filename() {
        let id = Uuid::new_v4();
        let ok_url = format!("{TEST_SUPABASE}/storage/v1/object/public/{TEST_BUCKET}/{id}.webp");
        assert!(validate_bucket_image_url(&ok_url, TEST_SUPABASE, TEST_BUCKET).is_ok());

        let bad_cases = [
            format!("{TEST_SUPABASE}/storage/v1/object/public/other-bucket/{id}.jpg"),
            format!("https://evil.supabase.co/storage/v1/object/public/{TEST_BUCKET}/{id}.jpg"),
            format!("{TEST_SUPABASE}/storage/v1/object/public/{TEST_BUCKET}/../{id}.jpg"),
            format!("{TEST_SUPABASE}/storage/v1/object/public/{TEST_BUCKET}/nested/{id}.jpg"),
            format!("{TEST_SUPABASE}/storage/v1/object/public/{TEST_BUCKET}/custom.jpg"),
            format!("{TEST_SUPABASE}/storage/v1/object/public/{TEST_BUCKET}/{id}.svg"),
            format!("{ok_url}?download=1"),
        ];
        for bad in bad_cases {
            assert!(
                validate_bucket_image_url(&bad, TEST_SUPABASE, TEST_BUCKET).is_err(),
                "phải từ chối: {bad}"
            );
        }
    }

    #[test]
    fn validate_dish_payload_checks_all_rules() {
        let dish = validate_dish_payload(valid_food_payload(), TEST_SUPABASE, TEST_BUCKET).unwrap();
        assert_eq!(dish.name, "Phở bò tái");
        assert_eq!(dish.tags, vec!["an-no"]);
        assert_eq!(dish.meal_times, vec![MealTime::Morning, MealTime::Noon]);

        let mut veg_seafood = valid_food_payload();
        veg_seafood.is_vegetarian = Some(true);
        veg_seafood.has_seafood = Some(true);
        assert!(validate_dish_payload(veg_seafood, TEST_SUPABASE, TEST_BUCKET).is_err());

        let mut missing_soup = valid_food_payload();
        missing_soup.is_soup = None;
        assert!(validate_dish_payload(missing_soup, TEST_SUPABASE, TEST_BUCKET).is_err());

        let mut drink_soup = valid_food_payload();
        drink_soup.kind = Some("drink".into());
        drink_soup.is_soup = Some(true);
        assert!(validate_dish_payload(drink_soup, TEST_SUPABASE, TEST_BUCKET).is_err());

        let mut drink_ok = valid_food_payload();
        drink_ok.kind = Some("drink".into());
        drink_ok.is_soup = None;
        assert!(
            !validate_dish_payload(drink_ok, TEST_SUPABASE, TEST_BUCKET)
                .unwrap()
                .is_soup
        );

        let mut long_name = valid_food_payload();
        long_name.name = Some("a".repeat(101));
        assert!(validate_dish_payload(long_name, TEST_SUPABASE, TEST_BUCKET).is_err());

        let mut bad_price = valid_food_payload();
        bad_price.price_min = Some(80_000);
        bad_price.price_max = Some(50_000);
        assert!(validate_dish_payload(bad_price, TEST_SUPABASE, TEST_BUCKET).is_err());
    }

    #[test]
    fn parse_hhmm_and_opening_hours_derive_expected_meals() {
        assert_eq!(parse_hhmm_minutes("00:00").unwrap(), 0);
        assert_eq!(parse_hhmm_minutes("07:30").unwrap(), 450);
        assert_eq!(parse_hhmm_minutes("23:59").unwrap(), 1439);
        assert!(parse_hhmm_minutes("24:00").is_err());
        assert!(parse_hhmm_minutes("7:30").is_err());
        assert!(parse_hhmm_minutes("12:60").is_err());

        // Quán sáng 06:00 - 11:00 chỉ lọt buổi Sáng (không lọt Trưa)
        assert_eq!(
            meal_times_from_opening_hours(360, 660),
            vec![MealTime::Morning]
        );
        // Quán 10:30 - 14:00 lọt Sáng và Trưa
        assert_eq!(
            meal_times_from_opening_hours(630, 840),
            vec![MealTime::Morning, MealTime::Noon]
        );
        // Quán qua đêm 18:00 - 02:00 lọt Tối và Khuya
        assert_eq!(
            meal_times_from_opening_hours(1080, 120),
            vec![MealTime::Evening, MealTime::Late]
        );
        // Quán 07:00 - 00:00 lọt cả 4 buổi
        assert_eq!(
            meal_times_from_opening_hours(420, 0),
            vec![
                MealTime::Morning,
                MealTime::Noon,
                MealTime::Evening,
                MealTime::Late
            ]
        );
        // Quán khuya 22:00 - 04:00 chỉ lọt Khuya
        assert_eq!(
            meal_times_from_opening_hours(1320, 240),
            vec![MealTime::Late]
        );

        let mut half_hours = valid_food_payload();
        half_hours.open_time = Some("08:00".into());
        assert!(validate_dish_payload(half_hours, TEST_SUPABASE, TEST_BUCKET).is_err());

        let mut equal_hours = valid_food_payload();
        equal_hours.open_time = Some("08:00".into());
        equal_hours.close_time = Some("08:00".into());
        assert!(validate_dish_payload(equal_hours, TEST_SUPABASE, TEST_BUCKET).is_err());

        let mut with_hours = valid_food_payload();
        with_hours.meal_times = vec![];
        with_hours.open_time = Some("10:30".into());
        with_hours.close_time = Some("14:00".into());
        let parsed = validate_dish_payload(with_hours, TEST_SUPABASE, TEST_BUCKET).unwrap();
        assert_eq!(parsed.open_time, Some(630));
        assert_eq!(parsed.close_time, Some(840));
        assert_eq!(parsed.meal_times, vec![MealTime::Morning, MealTime::Noon]);
    }
}
