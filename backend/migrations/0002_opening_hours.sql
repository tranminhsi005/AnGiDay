-- Bổ sung giờ mở cửa / đóng cửa (lưu dạng số phút từ 00:00, khoảng 0..=1439).
-- Cột nullable để tương thích ngược với dữ liệu seed cũ (vẫn dùng meal_times).

ALTER TABLE dishes
    ADD COLUMN IF NOT EXISTS open_time SMALLINT,
    ADD COLUMN IF NOT EXISTS close_time SMALLINT;

ALTER TABLE dishes
    DROP CONSTRAINT IF EXISTS dishes_opening_hours_chk;

ALTER TABLE dishes
    ADD CONSTRAINT dishes_opening_hours_chk CHECK (
        (open_time IS NULL AND close_time IS NULL)
        OR (
            open_time IS NOT NULL
            AND close_time IS NOT NULL
            AND open_time BETWEEN 0 AND 1439
            AND close_time BETWEEN 0 AND 1439
            AND open_time <> close_time
        )
    );
