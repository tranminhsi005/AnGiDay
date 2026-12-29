# --- Stage 1: Build release binary ---
FROM rust:1-bookworm AS builder
WORKDIR /app

# Cache dependencies trước để rebuild nhanh hơn trên Render
COPY Cargo.toml Cargo.lock ./
RUN mkdir src && echo "fn main() {}" > src/main.rs && touch src/lib.rs \
    && cargo build --release \
    && rm -rf src

# Copy mã nguồn thật và migrations (được nhúng vào binary qua sqlx::migrate!)
COPY migrations ./migrations
COPY src ./src
RUN touch src/main.rs src/lib.rs && cargo build --release --bin an-gi-gio-backend

# --- Stage 2: Runtime gọn, chạy non-root ---
FROM debian:bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --shell /usr/sbin/nologin appuser

WORKDIR /app
COPY --from=builder /app/target/release/an-gi-gio-backend /app/an-gi-gio-backend

USER appuser
ENV PORT=10000
EXPOSE 10000

CMD ["/app/an-gi-gio-backend"]