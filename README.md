# Ăn Gì Giờ?

Web chọn món ăn và đồ uống ngẫu nhiên theo tiêu chí (toàn bộ giao diện tiếng Việt, ưu tiên màn hình điện thoại từ 360px).

- **Frontend:** React 19 + Vite 6 + TypeScript + `@phosphor-icons/react`
- **Backend:** Rust monolithic (`axum 0.8`, `sqlx 0.8`, `tokio 1`, `reqwest 0.12`, `tower-http 0.6`)
- **Database & Ảnh:** PostgreSQL trên Supabase + Supabase Storage (bucket công khai `dish-images`)
- **Thời tiết:** Open-Meteo (gọi thẳng từ trình duyệt, không gửi hay lưu vị trí về backend)

> Frontend chỉ gọi API của backend Axum (riêng thời tiết gọi thẳng Open-Meteo). Frontend không truy cập trực tiếp database hay bucket để ghi và **không bao giờ** chứa `SUPABASE_SECRET_KEY`.

## Cấu trúc thư mục

```text
AnGi/
├── backend/
│   ├── Cargo.toml
│   ├── .env.example
│   ├── migrations/
│   │   └── 0001_init.sql       # Schema, constraints, indexes, trigger, 4 tags cố định, RLS không policy
│   ├── src/
│   │   ├── main.rs             # CLI: migrate | seed | chạy HTTP server
│   │   ├── lib.rs
│   │   ├── config.rs           # Đọc & che secret khi Debug
│   │   ├── db.rs               # Pool, chạy migration, chặn chạy test trên Supabase thật
│   │   ├── error.rs            # Lỗi JSON thống nhất tiếng Việt
│   │   ├── models.rs           # DTO / domain types
│   │   ├── rate_limit.rs       # Giới hạn tần suất theo IP (in-memory)
│   │   ├── seed.rs             # 64 món ăn + 32 đồ uống (idempotent)
│   │   ├── validation.rs       # Magic bytes ảnh, bucket URL, Google Maps URL, payload món
│   │   └── routes/
│   │       ├── mod.rs          # Router Axum 0.8, CORS, AppState
│   │       ├── tags.rs         # GET /api/tags
│   │       ├── spin.rs         # GET /api/spin
│   │       ├── dishes.rs       # CRUD /api/dishes
│   │       └── images.rs       # POST /api/images
│   └── tests/
│       ├── spin_api.rs         # Integration test Postgres local (#[ignore])
│       └── dishes_api.rs       # Integration test Postgres local (#[ignore])
├── frontend/
│   ├── .env.example
│   ├── index.html
│   ├── src/
│   │   ├── App.tsx             # Điều hướng Quay món (/) & Quản lý món (/quan-ly)
│   │   ├── index.css           # Design tokens, responsive 360px, reduced-motion
│   │   ├── types.ts
│   │   ├── api/                # client.ts, weather.ts
│   │   ├── utils/              # format.ts, storage.ts, spinQuery.ts, dishValidation.ts
│   │   ├── components/         # DishCard, DishImage, DefaultDishArt, FilterPanel, DishForm, ConfirmDeleteDialog
│   │   └── pages/              # SpinPage.tsx, ManageDishesPage.tsx
│   └── tests/                  # Unit test thuần chạy bằng node --test
└── README.md
```

## Yêu cầu môi trường

- Rust stable (`rustc`, `cargo`)
- Node.js 22+ / 24+ và `npm`
- Một project Supabase miễn phí (hoặc Postgres local khi chạy integration test)

## Cài đặt từ đầu

### Bước 1. Thiết lập Supabase (Database & Bucket ảnh)

1. Tạo project mới trên [Supabase](https://supabase.com/dashboard).
2. Lấy chuỗi kết nối **`DATABASE_URL`**:
   - Vào **Connect** (nút trên thanh header dự án) → chọn **Session pooler** (cổng `5432`, host dạng `aws-0-<region>.pooler.supabase.com`).
   - **Lưu ý:** không dùng Transaction pooler (cổng `6543`) vì SQLx dùng prepared statements theo session.
3. Lấy **`SUPABASE_URL`** và **`SUPABASE_SECRET_KEY`**:
   - Vào **Project Settings → API Keys**.
   - Sao chép Project URL (`https://<project-ref>.supabase.co`) và **Secret key** (`sb_secret_...`).
   - Tuyệt đối không đưa secret key vào `frontend/.env` hoặc commit lên git.
4. **Tạo bucket `dish-images` (Supabase Storage):**
   - Vào **Storage → New bucket**.
   - Đặt tên: `dish-images`.
   - Bật **Public bucket** (để frontend đọc ảnh công khai qua URL `/storage/v1/object/public/dish-images/<uuid>.<ext>`).
   - *(Khuyến nghị)* Ở phần cấu hình bucket: đặt **File size limit** = `20 MB` và **Allowed MIME types** = `image/jpeg, image/png, image/webp`.
   - **Không tạo policy ghi (INSERT/UPDATE/DELETE)** cho `anon` hoặc `authenticated` — chỉ backend dùng `SUPABASE_SECRET_KEY` mới được tải ảnh lên.

### Bước 2. Cấu hình biến môi trường

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Điền `backend/.env`:

```env
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_your_secret_key_here
SUPABASE_BUCKET=dish-images
FRONTEND_ORIGIN=http://localhost:5173
PORT=3000
```

Điền `frontend/.env`:

```env
VITE_API_URL=http://localhost:3000
```

### Bước 3. Chạy migration và seed dữ liệu mẫu

```powershell
cd backend
cargo run -- migrate
cargo run -- seed
```

- Migration [0001_init.sql](backend/migrations/0001_init.sql) tạo `tags`, `dishes`, `dish_tags`, ràng buộc `CHECK`, indexes (partial + GIN), trigger `updated_at`, 4 dịp cố định (`hen-ho`, `an-vat`, `cong-vien`, `an-no`), đồng thời **bật RLS trên cả 3 bảng và không tạo policy** để anon key không đọc/ghi được qua Supabase REST API.
- Seed thêm **64 món ăn và 32 đồ uống Việt Nam** (tổng 96 món) với UUID cố định. Chạy lại `cargo run -- seed` lần 2 sẽ **không tạo bản trùng** (`dishes_inserted = 0`, `dish_tags_inserted = 0`).

### Bước 4. Cài dependencies frontend & chạy ứng dụng

Mở 2 cửa sổ terminal:

```powershell
# Terminal 1: Backend Axum (mặc định http://0.0.0.0:3000)
cd backend
cargo run
```

```powershell
# Terminal 2: Frontend Vite (mặc định http://localhost:5173)
cd frontend
npm install
npm run dev
```

Mở URL Vite hiển thị trên trình duyệt. Có 2 màn hình:
- **Quay món** (`/`): chọn chế độ, dịp, khoảng giá, buổi (tự chọn theo giờ máy), nút Trời đang mưa (tự phát hiện qua Open-Meteo nếu cho phép vị trí), danh sách Né (lưu `localStorage`).
- **Quản lý món** (`/quan-ly`): tìm theo tên, lọc loại/dịp, phân trang, thêm/sửa, tải ảnh, link Google Maps và xóa mềm có hộp xác nhận.

## Danh sách API

Mọi lỗi đều trả JSON thống nhất `{ "error": { "code": "...", "message": "..." } }` tiếng Việt với mã `400` / `404` / `413` / `429` / `500`.

| Method | Đường dẫn | Mô tả |
|---|---|---|
| `GET` | `/health` | Kiểm tra server sống |
| `GET` | `/api/tags` | Danh sách 4 dịp cố định |
| `GET` | `/api/spin` | Quay món (`mode`, `tag`, `min`, `max`, `meal`, `rain`, `no_seafood`, `no_spicy`, `vegetarian`, `skipped`, `current_food`, `current_drink`, `reroll`) |
| `GET` | `/api/dishes` | Danh sách phân trang (`q`, `kind`, `tag`, `page`, `limit`) |
| `GET` | `/api/dishes/{id}` | Chi tiết một món |
| `POST` | `/api/dishes` | Thêm món (giới hạn 30 req/phút/IP) |
| `PUT` | `/api/dishes/{id}` | Cập nhật món (giới hạn 30 req/phút/IP) |
| `DELETE` | `/api/dishes/{id}` | Xóa mềm (`deleted_at = now()`, giới hạn 30 req/phút/IP) |
| `POST` | `/api/images` | Upload ảnh JPG/PNG/WebP ≤ 20 MB kiểm tra magic bytes (giới hạn 10 req/phút/IP) |

Ví dụ gọi thử bằng PowerShell:

```powershell
Invoke-RestMethod "http://localhost:3000/api/tags"
Invoke-RestMethod "http://localhost:3000/api/spin?mode=combo&tag=an-no&meal=noon&min=50000&max=120000"
Invoke-RestMethod "http://localhost:3000/api/dishes?q=pho&kind=food&page=1&limit=10"
```

## Kiểm thử & Build

Backend (unit + HTTP validation, không chạm database thật):

```powershell
cd backend
cargo test
cargo clippy --all-targets -- -D warnings
```

Backend integration tests với **PostgreSQL local** (code tự chặn host Supabase bằng `assert_not_supabase`):

```powershell
cd backend
$env:TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/angi_test"
cargo test --test spin_api -- --ignored --test-threads=1
cargo test --test dishes_api -- --ignored --test-threads=1
```

Frontend:

```powershell
cd frontend
node --test tests/spin-utils.test.ts tests/dish-validation.test.ts
npm run build
```

## Nguồn dữ liệu & tiến độ

- Dữ liệu thời tiết: [Open-Meteo](https://open-meteo.com/) (không gửi vị trí về backend, không lưu vị trí).
- Tiến độ hoàn thành:
  - [x] **Giai đoạn 1:** Khung project monolithic, migration, seed (96 món).
  - [x] **Giai đoạn 2:** API `/api/tags`, `/api/spin` kèm test bộ lọc, combo, Quay lại, trọng số.
  - [x] **Giai đoạn 3:** Màn hình quay (bộ lọc, thẻ kết quả, nút Quay / Quay lại / Bỏ qua / Xem quán, buổi theo giờ máy, thời tiết Open-Meteo, danh sách né lưu `localStorage`).
  - [x] **Giai đoạn 4:** Quản lý món (CRUD, tìm/lọc/phân trang, upload ảnh Supabase Storage, validate link Maps, rate limit theo IP, kèm test).
  - [x] **Giai đoạn 5:** Hiệu ứng quay nhẹ (`prefers-reduced-motion`), trạng thái đang tải/lỗi/rỗng, tối ưu 360px, tài liệu cài đặt đầy đủ.
