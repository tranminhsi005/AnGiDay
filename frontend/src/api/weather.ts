export function isRainingFromWeather(precipitation: number, weatherCode: number): boolean {
  if (precipitation > 0) return true;
  if (weatherCode >= 51 && weatherCode <= 67) return true;
  if (weatherCode >= 80 && weatherCode <= 82) return true;
  if (weatherCode >= 95 && weatherCode <= 99) return true;
  return false;
}

function getCurrentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: 6000,
      maximumAge: 600_000,
    });
  });
}

/**
 * Gọi thẳng Open-Meteo từ trình duyệt. Không gửi và không lưu vị trí người dùng.
 * Trả null nếu người dùng từ chối quyền vị trí hoặc API lỗi.
 */
export async function detectRainFromBrowser(signal?: AbortSignal): Promise<boolean | null> {
  try {
    const position = await getCurrentPosition();
    if (signal?.aborted) return null;

    const lat = position.coords.latitude.toFixed(4);
    const lon = position.coords.longitude.toFixed(4);
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}` +
      `&longitude=${encodeURIComponent(lon)}&current=precipitation,weather_code`;

    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) return null;

    const data: unknown = await response.json();
    if (typeof data !== 'object' || data === null) return null;

    const current = (data as { current?: unknown }).current;
    if (typeof current !== 'object' || current === null) return null;

    const { precipitation, weather_code: weatherCode } = current as {
      precipitation?: unknown;
      weather_code?: unknown;
    };
    if (typeof precipitation !== 'number' || typeof weatherCode !== 'number') {
      return null;
    }

    return isRainingFromWeather(precipitation, weatherCode);
  } catch {
    return null;
  }
}
