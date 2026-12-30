use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::AppError;

pub const VALID_TAG_SLUGS: [&str; 4] = ["hen-ho", "an-vat", "cong-vien", "an-no"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DishKind {
    Food,
    Drink,
}

impl DishKind {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Food => "food",
            Self::Drink => "drink",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "food" => Some(Self::Food),
            "drink" => Some(Self::Drink),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MealTime {
    Morning,
    Noon,
    Evening,
    Late,
}

impl MealTime {
    pub const ALL: [Self; 4] = [Self::Morning, Self::Noon, Self::Evening, Self::Late];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Morning => "morning",
            Self::Noon => "noon",
            Self::Evening => "evening",
            Self::Late => "late",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "morning" => Some(Self::Morning),
            "noon" => Some(Self::Noon),
            "evening" => Some(Self::Evening),
            "late" => Some(Self::Late),
            _ => None,
        }
    }
}

pub fn format_minutes_hhmm(mins: i16) -> String {
    let h = mins.div_euclid(60);
    let m = mins.rem_euclid(60);
    format!("{h:02}:{m:02}")
}

/// Tính danh sách buổi giao với khung giờ mở–đóng cửa (hỗ trợ cả quán mở qua đêm).
pub fn meal_times_from_opening_hours(open_min: i16, close_min: i16) -> Vec<MealTime> {
    let mut meals = Vec::new();
    let overlaps = |start: i16, end: i16| -> bool {
        if open_min < close_min {
            open_min < end && close_min > start
        } else {
            open_min < end || close_min > start
        }
    };

    if overlaps(300, 660) {
        meals.push(MealTime::Morning);
    }
    if overlaps(660, 960) {
        meals.push(MealTime::Noon);
    }
    if overlaps(960, 1320) {
        meals.push(MealTime::Evening);
    }
    if open_min > close_min || open_min < 300 || close_min > 1320 {
        meals.push(MealTime::Late);
    }
    meals
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Tag {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Dish {
    pub id: Uuid,
    pub name: String,
    pub kind: DishKind,
    pub price_min: i32,
    pub price_max: i32,
    pub meal_times: Vec<MealTime>,
    pub tags: Vec<String>,
    pub has_seafood: bool,
    pub is_spicy: bool,
    pub is_vegetarian: bool,
    pub is_soup: bool,
    pub image_url: Option<String>,
    pub maps_url: Option<String>,
    pub open_time: Option<String>,
    pub close_time: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Bản ghi thô ánh xạ trực tiếp từ truy vấn Postgres trước khi đổi sang `Dish`.
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct DishRow {
    pub id: Uuid,
    pub name: String,
    pub kind: String,
    pub price_min: i32,
    pub price_max: i32,
    pub meal_times: Vec<String>,
    pub tags: Vec<String>,
    pub has_seafood: bool,
    pub is_spicy: bool,
    pub is_vegetarian: bool,
    pub is_soup: bool,
    pub image_url: Option<String>,
    pub maps_url: Option<String>,
    pub open_time: Option<i16>,
    pub close_time: Option<i16>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl DishRow {
    pub fn into_dish(self) -> Result<Dish, AppError> {
        let kind = DishKind::parse(&self.kind).ok_or_else(|| {
            tracing::error!(dish_id = %self.id, kind = %self.kind, "Giá trị kind không hợp lệ trong DB");
            AppError::Internal
        })?;

        let mut meal_times = Vec::with_capacity(self.meal_times.len());
        for raw in self.meal_times {
            let meal = MealTime::parse(&raw).ok_or_else(|| {
                tracing::error!(dish_id = %self.id, meal = %raw, "Giá trị meal_time không hợp lệ trong DB");
                AppError::Internal
            })?;
            meal_times.push(meal);
        }

        Ok(Dish {
            id: self.id,
            name: self.name,
            kind,
            price_min: self.price_min,
            price_max: self.price_max,
            meal_times,
            tags: self.tags,
            has_seafood: self.has_seafood,
            is_spicy: self.is_spicy,
            is_vegetarian: self.is_vegetarian,
            is_soup: self.is_soup,
            image_url: self.image_url,
            maps_url: self.maps_url,
            open_time: self.open_time.map(format_minutes_hhmm),
            close_time: self.close_time.map(format_minutes_hhmm),
            created_at: self.created_at,
            updated_at: self.updated_at,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SpinMode {
    Food,
    Drink,
    #[default]
    Combo,
}

impl SpinMode {
    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "food" => Some(Self::Food),
            "drink" => Some(Self::Drink),
            "combo" => Some(Self::Combo),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RerollTarget {
    Food,
    Drink,
}

impl RerollTarget {
    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "food" => Some(Self::Food),
            "drink" => Some(Self::Drink),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SpinStatus {
    Ok,
    NoMatch,
    OnlyOption,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpinResponse {
    pub food: Option<Dish>,
    pub drink: Option<Dish>,
    pub total_min: Option<i64>,
    pub total_max: Option<i64>,
    pub status: SpinStatus,
}

impl SpinResponse {
    pub const fn no_match() -> Self {
        Self {
            food: None,
            drink: None,
            total_min: None,
            total_max: None,
            status: SpinStatus::NoMatch,
        }
    }

    pub fn single_food(food: Dish, status: SpinStatus) -> Self {
        let total_min = Some(i64::from(food.price_min));
        let total_max = Some(i64::from(food.price_max));
        Self {
            food: Some(food),
            drink: None,
            total_min,
            total_max,
            status,
        }
    }

    pub fn single_drink(drink: Dish, status: SpinStatus) -> Self {
        let total_min = Some(i64::from(drink.price_min));
        let total_max = Some(i64::from(drink.price_max));
        Self {
            food: None,
            drink: Some(drink),
            total_min,
            total_max,
            status,
        }
    }

    pub fn combo(food: Dish, drink: Dish, status: SpinStatus) -> Self {
        let total_min = Some(i64::from(food.price_min) + i64::from(drink.price_min));
        let total_max = Some(i64::from(food.price_max) + i64::from(drink.price_max));
        Self {
            food: Some(food),
            drink: Some(drink),
            total_min,
            total_max,
            status,
        }
    }
}
