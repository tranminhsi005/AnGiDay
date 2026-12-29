# Nhiệm vụ: xây dựng web "Ăn Gì Giờ?"

Bạn là lập trình viên full-stack. Hãy xây dựng một web giúp người không biết hôm nay ăn gì, uống gì: chọn vài tiêu chí, bấm quay, nhận kết quả ngẫu nhiên. Toàn bộ chữ trên giao diện là tiếng Việt, ưu tiên màn hình điện thoại.

## 1. Cách làm việc

- Làm theo từng giai đoạn ở mục 11. Xong mỗi giai đoạn thì dừng, báo đã làm gì, cách chạy thử, còn thiếu gì, rồi chờ tôi đồng ý.
- Không tự thêm tính năng ngoài tài liệu này. Có đề xuất thì hỏi trước.
- Chỗ nào chưa rõ và ảnh hưởng tới database, API hoặc bảo mật thì hỏi, đừng đoán.
- Dùng phiên bản ổn định của thư viện, kiểm tra tài liệu của đúng phiên bản đó (nhất là cú pháp Axum).
- Không ghi khóa bí mật vào code hoặc commit lên git.
- Không chạy test hay lệnh xóa dữ liệu trên database Supabase thật.

## 2. Công nghệ

- Frontend: React + Vite + TypeScript.
- Backend: Rust, Axum, SQLx, Tokio.
- Database: PostgreSQL trên Supabase.
- Ảnh: Supabase Storage (bucket).
- Thời tiết: Open-Meteo.

Frontend chỉ gọi API của Axum (riêng thời tiết gọi thẳng Open-Meteo). Frontend không truy cập trực tiếp database hay bucket để ghi.

Cấu trúc thư mục: `backend/` (có `migrations/`), `frontend/`, `README.md`.

## 3. Phạm vi

**Không làm:** đăng nhập, phân quyền, phòng chung cho nhóm, giới hạn số lần quay, chống trùng món theo ngày, lưu lịch sử, ưu tiên theo sở thích, deploy.

Ai vào web cũng được thêm, sửa, xóa mọi món.

## 4. Quay món

### 4.1. Bộ lọc

| Bộ lọc | Giá trị |
|---|---|
| Chế độ | Món / Nước / Món + Nước (mặc định) |
| Dịp (chọn 1) | Hẹn hò, Ăn vặt, Đi chơi công viên, Ăn cơm cho no |
| Khoảng giá | min và max (VND), có nút chọn nhanh và ô tự nhập |
| Buổi | Sáng, Trưa, Tối, Khuya |
| Trời mưa | Bật/tắt |
| Né | Dị ứng hải sản, Không ăn cay, Ăn chay (chọn nhiều) |

Dịp, buổi và danh sách né áp dụng cho **cả món và nước**.

### 4.2. Luật lọc

- Không lấy món đã xóa (`deleted_at` khác null).
- Một món khớp giá khi `price_min <= max` và `price_max >= min`.
- Chế độ Món + Nước tính giá theo **tổng**: `food.price_min + drink.price_min <= max` và `food.price_max + drink.price_max >= min`.
- Danh sách né là loại hẳn: dị ứng hải sản thì `has_seafood = false`; không ăn cay thì `is_spicy = false`; ăn chay thì `is_vegetarian = true`.

### 4.3. Trọng số ngẫu nhiên

- Mỗi món có trọng số 1.
- Món nằm trong danh sách bỏ qua: nhân 0.1.
- Trời mưa và món có `is_soup = true`: nhân 3.
- Trọng số của một cặp món + nước là tích hai trọng số.

Chọn trong database bằng:

```sql
ORDER BY -ln(1 - random()) / weight
LIMIT 1
```

Ở chế độ Món + Nước, chọn trên tập các cặp hợp lệ (cross join), để không chọn phải món mà không có nước nào vừa ngân sách.

### 4.4. Hành vi các nút

Món và nước hiển thị thành hai thẻ riêng, mỗi thẻ có nút riêng.

- **Quay:** ra kết quả mới theo bộ lọc hiện tại.
- **Quay lại:** đổi thẻ đó sang món khác, giữ nguyên thẻ còn lại. Món đang hiện bị loại trong đúng lượt này. Tổng giá vẫn phải thỏa ngân sách.
- **Bỏ qua:** thêm món vào danh sách bỏ qua rồi đổi sang món khác như Quay lại. Món bị bỏ qua **ít ra hơn**, không bị loại hẳn.
- **Xem quán:** chỉ hiện khi món có `maps_url`, mở tab mới với `rel="noopener noreferrer"`.

Danh sách bỏ qua chỉ giữ trong state của React, tải lại trang là mất.

Nếu không còn món nào khác để đổi: giữ món hiện tại và báo "Chỉ còn món này phù hợp".
Nếu không có kết quả: gợi ý đổi dịp, nới khoảng giá hoặc bỏ bớt bộ lọc.
Đổi bộ lọc thì xóa kết quả đang hiện.

### 4.5. Buổi và thời tiết

- Tự chọn buổi theo giờ máy, người dùng đổi được: Sáng 05:00–10:59, Trưa 11:00–15:59, Tối 16:00–21:59, Khuya 22:00–04:59.
- Xin quyền vị trí, gọi `https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..&current=precipitation,weather_code`.
- Coi là đang mưa khi `precipitation > 0` hoặc `weather_code` thuộc 51–67, 80–82, 95–99.
- Nút "Trời đang mưa" luôn hiện; người dùng đã bấm thì không tự ghi đè.
- Bị từ chối vị trí hoặc API lỗi thì web vẫn quay bình thường.
- Ghi nguồn "Dữ liệu thời tiết: Open-Meteo" ở chân trang.
- Không gửi vị trí về backend, không lưu vị trí.

### 4.6. Danh sách né

Lưu lựa chọn vào `localStorage` (bọc try/catch). Hiện dòng ghi chú: "Thông tin món do người dùng nhập. Nếu bạn bị dị ứng, hãy hỏi lại quán."

## 5. Quản lý món

Trang danh sách có tìm theo tên, lọc theo loại và dịp, phân trang. Có form thêm/sửa và hộp xác nhận trước khi xóa.

| Trường | Bắt buộc | Quy tắc |
|---|---|---|
| Tên | Có | 1–100 ký tự sau khi trim |
| Loại | Có | Món hoặc Nước |
| Giá thấp nhất, cao nhất | Có | Số nguyên, 0 < min <= max <= 100.000.000 |
| Dịp | Có | Chọn ít nhất 1 |
| Buổi | Có | Chọn ít nhất 1 |
| Có hải sản | Có | Chọn Có/Không, không đặt sẵn |
| Cay | Có | Chọn Có/Không, không đặt sẵn |
| Chay | Có | Chọn Có/Không, không đặt sẵn |
| Món có nước | Có với món ăn | Đồ uống luôn là `false` |
| Ảnh | Không | Xem mục 8 |
| Link Google Maps | Không | Xem mục 9 |

Không được vừa "chay" vừa "có hải sản". Kiểm tra ở cả frontend và backend.

## 6. Database (viết bằng migration)

**dishes**
- `id` uuid, khóa chính, `default gen_random_uuid()`
- `name` text not null
- `kind` text not null, check in (`food`, `drink`)
- `price_min`, `price_max` integer not null, có check
- `meal_times` text[] not null, check không rỗng và chỉ gồm `morning`, `noon`, `evening`, `late`
- `has_seafood`, `is_spicy`, `is_vegetarian`, `is_soup` boolean not null
- `image_url`, `maps_url` text, được null
- `created_at`, `updated_at` timestamptz not null
- `deleted_at` timestamptz, được null

**tags**: `id`, `slug` unique, `name`. Dữ liệu cố định: `hen-ho`, `an-vat`, `cong-vien`, `an-no`. Không có chức năng sửa tag.

**dish_tags**: `dish_id`, `tag_id`, khóa chính ghép, có foreign key.

Bật RLS trên cả ba bảng và **không tạo policy**, để anon key không đọc/ghi được qua REST API của Supabase. Axum kết nối Postgres bằng connection string nên vẫn truy cập được. Dùng Session pooler của Supabase cho `DATABASE_URL`.

Xóa món là xóa mềm (`deleted_at`), không xóa dòng và không xóa ảnh.

## 7. API

| Method | Đường dẫn | Việc |
|---|---|---|
| GET | `/api/tags` | Danh sách dịp |
| GET | `/api/spin` | Quay |
| GET | `/api/dishes` | Danh sách, tìm, lọc, phân trang |
| GET | `/api/dishes/{id}` | Chi tiết |
| POST | `/api/dishes` | Thêm |
| PUT | `/api/dishes/{id}` | Sửa |
| DELETE | `/api/dishes/{id}` | Xóa mềm |
| POST | `/api/images` | Tải ảnh lên |

Tham số `/api/spin`:
- `mode` = `food` | `drink` | `combo`
- `tag`, `min`, `max`, `meal`
- `rain`, `no_seafood`, `no_spicy`, `vegetarian` (boolean)
- `skipped`: các id cách nhau bằng dấu phẩy, tối đa 100
- `current_food`, `current_drink`: id đang hiện
- `reroll` = `food` | `drink`, bỏ trống khi quay mới. Khi `reroll=food` trong combo thì loại `current_food` và giữ `current_drink`; `reroll=drink` làm ngược lại.

Phản hồi: `{ food, drink, total_min, total_max, status }`, với `status` là `ok`, `no_match` hoặc `only_option`. Trường không dùng trả `null`.

Lỗi trả JSON thống nhất `{ error: { code, message } }`, mã 400/404/413/429/500, message tiếng Việt. Không lộ lỗi SQL ra ngoài. Mọi query dùng tham số bind.

## 8. Ảnh

- Bucket `dish-images`, đọc công khai.
- Chỉ backend được tải lên, dùng secret key của Supabase. Key này không bao giờ xuất hiện ở frontend.
- Chỉ nhận jpg, png, webp, tối đa 2 MB. Kiểm tra nội dung file thật (magic bytes), không tin đuôi file.
- Tên file do server sinh bằng UUID.
- `POST /api/dishes` và `PUT` chỉ nhận `image_url` thuộc bucket này.
- Món không có ảnh thì hiện ảnh mặc định.

## 9. Link Google Maps

Phân tích bằng thư viện URL (không so chuỗi). Chỉ nhận `https` với:
- host `maps.app.goo.gl` hoặc `maps.google.com`
- host `google.com`, `www.google.com`, `google.com.vn`, `www.google.com.vn` và đường dẫn bắt đầu bằng `/maps`
- host `goo.gl` và đường dẫn bắt đầu bằng `/maps`

## 10. Bảo vệ tối thiểu, dữ liệu mẫu, cấu hình

- Vì không có đăng nhập: giới hạn tần suất theo IP cho các API thêm, sửa, xóa, tải ảnh.
- CORS chỉ cho phép `FRONTEND_ORIGIN`.
- Seed ít nhất 60 món ăn và 30 đồ uống Việt Nam, giá VND hợp lý. Mỗi dịp, mỗi buổi đều có cả món và nước; có đủ món chay, món không cay, món có nước. Chạy lại seed không tạo bản trùng.
- Biến môi trường backend: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_BUCKET`, `FRONTEND_ORIGIN`, `PORT`.
- Biến môi trường frontend: `VITE_API_URL`.
- Có `.env.example` cho cả hai.

## 11. Các giai đoạn

1. **Database:** khung project, migration, seed.
2. **API quay:** `/api/tags`, `/api/spin`, kèm test cho bộ lọc, combo, Quay lại.
3. **Màn hình quay:** bộ lọc, thẻ kết quả, các nút, buổi, thời tiết, danh sách né.
4. **Quản lý món:** CRUD, tải ảnh, link Maps, kèm test validate.
5. **Hoàn thiện:** hiệu ứng quay nhẹ (tắt khi `prefers-reduced-motion`), trạng thái đang tải/lỗi/rỗng, README hướng dẫn cài đặt từ đầu gồm cả bước tạo bucket.

## 12. Điều kiện hoàn thành

- [ ] `cargo test`, `cargo clippy` và build frontend chạy không lỗi.
- [ ] Bật "Dị ứng hải sản" thì không bao giờ ra món có hải sản; tương tự với không cay và ăn chay.
- [ ] Combo luôn thỏa luật tổng giá ở mục 4.2, kể cả sau khi Quay lại một thẻ.
- [ ] Quay lại không ra đúng món đang hiện khi còn món khác.
- [ ] Món bị Bỏ qua vẫn có thể ra nhưng ít hơn.
- [ ] Món không có link thì không hiện nút Xem quán.
- [ ] Món đã xóa không xuất hiện ở danh sách và kết quả quay.
- [ ] Secret key không có trong bundle frontend.
- [ ] Dùng được trên màn hình rộng 360px.
