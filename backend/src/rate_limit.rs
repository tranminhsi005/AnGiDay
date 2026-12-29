use std::collections::HashMap;
use std::convert::Infallible;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::{ConnectInfo, FromRequestParts};
use axum::http::request::Parts;

use crate::error::AppError;

#[derive(Debug)]
struct WindowState {
    count: u32,
    started_at: Instant,
}

/// shortcut: bộ giới hạn theo IP lưu trong bộ nhớ 1 tiến trình; chuyển sang store dùng chung khi chạy nhiều instance.
#[derive(Clone, Debug)]
pub struct IpRateLimiter {
    max_requests: u32,
    window: Duration,
    entries: Arc<Mutex<HashMap<IpAddr, WindowState>>>,
}

impl IpRateLimiter {
    pub fn new(max_requests: u32, window: Duration) -> Self {
        Self {
            max_requests,
            window,
            entries: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn check(&self, ip: IpAddr) -> Result<(), AppError> {
        self.check_at(ip, Instant::now())
    }

    fn check_at(&self, ip: IpAddr, now: Instant) -> Result<(), AppError> {
        let mut map = self
            .entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());

        if map.len() > 2048 {
            map.retain(|_, state| now.duration_since(state.started_at) < self.window);
        }

        let entry = map.entry(ip).or_insert(WindowState {
            count: 0,
            started_at: now,
        });

        if now.duration_since(entry.started_at) >= self.window {
            entry.count = 0;
            entry.started_at = now;
        }

        if entry.count >= self.max_requests {
            return Err(AppError::rate_limited(
                "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
            ));
        }

        entry.count += 1;
        Ok(())
    }
}

/// Lấy IP kết nối trực tiếp từ socket (không tin X-Forwarded-For để tránh giả mạo IP).
/// Trong `oneshot` test không gắn `ConnectInfo`, fallback về loopback.
#[derive(Debug, Clone, Copy)]
pub struct ClientIp(pub IpAddr);

impl<S: Send + Sync> FromRequestParts<S> for ClientIp {
    type Rejection = Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let ip = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|ConnectInfo(addr)| addr.ip())
            .unwrap_or(IpAddr::V4(Ipv4Addr::LOCALHOST));
        Ok(Self(ip))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rate_limiter_blocks_over_quota_isolates_ips_and_resets_after_window() {
        let limiter = IpRateLimiter::new(2, Duration::from_secs(60));
        let ip_a = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1));
        let ip_b = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 2));
        let t0 = Instant::now();

        assert!(limiter.check_at(ip_a, t0).is_ok());
        assert!(limiter.check_at(ip_a, t0).is_ok());
        assert!(matches!(
            limiter.check_at(ip_a, t0),
            Err(AppError::RateLimited(_))
        ));

        // IP khác không bị ảnh hưởng
        assert!(limiter.check_at(ip_b, t0).is_ok());

        // Sau khi hết cửa sổ thời gian thì được phép lại
        let t1 = t0 + Duration::from_secs(61);
        assert!(limiter.check_at(ip_a, t1).is_ok());
    }
}
