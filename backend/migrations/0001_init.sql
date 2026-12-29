-- Schema khởi tạo cho web "Ăn Gì Giờ?"
-- Không tạo policy RLS: anon/authenticated key không đọc/ghi được qua Supabase REST API.
-- Backend Axum kết nối trực tiếp Postgres bằng DATABASE_URL (Session pooler).

CREATE TABLE IF NOT EXISTS tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL
);

INSERT INTO tags (slug, name) VALUES
    ('hen-ho', 'Hẹn hò'),
    ('an-vat', 'Ăn vặt'),
    ('cong-vien', 'Đi chơi công viên'),
    ('an-no', 'Ăn cơm cho no')
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS dishes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    kind TEXT NOT NULL CHECK (kind IN ('food', 'drink')),
    price_min INTEGER NOT NULL,
    price_max INTEGER NOT NULL,
    meal_times TEXT[] NOT NULL CHECK (
        cardinality(meal_times) > 0
        AND meal_times <@ ARRAY['morning', 'noon', 'evening', 'late']::TEXT[]
    ),
    has_seafood BOOLEAN NOT NULL,
    is_spicy BOOLEAN NOT NULL,
    is_vegetarian BOOLEAN NOT NULL,
    is_soup BOOLEAN NOT NULL,
    image_url TEXT,
    maps_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    CHECK (price_min > 0 AND price_min <= price_max AND price_max <= 100000000),
    CHECK (NOT (is_vegetarian AND has_seafood)),
    CHECK (kind <> 'drink' OR is_soup = false)
);

CREATE TABLE IF NOT EXISTS dish_tags (
    dish_id UUID NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
    tag_id UUID NOT NULL REFERENCES tags(id) ON DELETE RESTRICT,
    PRIMARY KEY (dish_id, tag_id)
);

-- Indexes phục vụ truy vấn quay món và quản lý danh sách (chỉ index các dòng chưa xóa mềm)
CREATE INDEX IF NOT EXISTS idx_dishes_active_kind_price
    ON dishes (kind, price_min, price_max)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_dishes_active_meal_times
    ON dishes USING GIN (meal_times)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_dishes_active_created_at
    ON dishes (created_at DESC, id DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_dish_tags_tag_dish
    ON dish_tags (tag_id, dish_id);

-- Tự động cập nhật updated_at khi sửa dòng dishes
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_dishes_set_updated_at ON dishes;
CREATE TRIGGER trg_dishes_set_updated_at
    BEFORE UPDATE ON dishes
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- Bật RLS trên cả ba bảng và cố ý không tạo bất kỳ policy nào
ALTER TABLE dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE dish_tags ENABLE ROW LEVEL SECURITY;
