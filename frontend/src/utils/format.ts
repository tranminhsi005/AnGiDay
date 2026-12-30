import type { MealTime, SpinMode } from '../types.ts';

export const MAX_PRICE_BOUND = 200_000_000;
export const MAX_SKIPPED_IDS = 100;

export const MODE_OPTIONS: ReadonlyArray<{ value: SpinMode; label: string }> = [
  { value: 'food', label: 'Món' },
  { value: 'drink', label: 'Nước' },
];

export const MEAL_OPTIONS: ReadonlyArray<{ value: MealTime; label: string; hours: string }> = [
  { value: 'morning', label: 'Sáng', hours: '05:00 – 10:59' },
  { value: 'noon', label: 'Trưa', hours: '11:00 – 15:59' },
  { value: 'evening', label: 'Tối', hours: '16:00 – 21:59' },
  { value: 'late', label: 'Khuya', hours: '22:00 – 04:59' },
];

export function parseHhmmMinutes(raw: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

/** Tính các khung giờ giao với giờ mở–đóng cửa (khớp logic backend, hỗ trợ qua đêm). */
export function deriveMealTimesFromHours(openTime: string, closeTime: string): MealTime[] {
  const openMin = parseHhmmMinutes(openTime);
  const closeMin = parseHhmmMinutes(closeTime);
  if (openMin === null || closeMin === null || openMin === closeMin) return [];

  const overlaps = (start: number, end: number) =>
    openMin < closeMin
      ? openMin < end && closeMin > start
      : openMin < end || closeMin > start;

  const meals: MealTime[] = [];
  if (overlaps(300, 660)) meals.push('morning');
  if (overlaps(660, 960)) meals.push('noon');
  if (overlaps(960, 1320)) meals.push('evening');
  if (openMin > closeMin || openMin < 300 || closeMin > 1320) meals.push('late');
  return meals;
}

export const PRICE_PRESETS: ReadonlyArray<{ label: string; min: string; max: string }> = [
  { label: 'Tất cả', min: '', max: '' },
  { label: 'Dưới 50k', min: '', max: '50000' },
  { label: '50k – 100k', min: '50000', max: '100000' },
  { label: '100k – 200k', min: '100000', max: '200000' },
  { label: 'Trên 200k', min: '200000', max: '' },
];

export const TAG_LABELS: Record<string, string> = {
  'hen-ho': 'Hẹn hò',
  'an-vat': 'Ăn vặt',
  'cong-vien': 'Đi chơi công viên',
  'an-no': 'Ăn cơm cho no',
};

export function formatVnd(amount: number): string {
  const rounded = Math.round(amount);
  const formatted = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${rounded < 0 ? '-' : ''}${formatted}đ`;
}

export function formatVndRange(min: number, max: number): string {
  if (min === max) {
    return formatVnd(min);
  }
  return `${formatVnd(min)} – ${formatVnd(max)}`;
}

export function getCurrentMealTime(date: Date = new Date()): MealTime {
  const hour = date.getHours();
  if (hour >= 5 && hour <= 10) return 'morning';
  if (hour >= 11 && hour <= 15) return 'noon';
  if (hour >= 16 && hour <= 21) return 'evening';
  return 'late';
}

export function validatePriceRange(
  minRaw: string,
  maxRaw: string,
): { min?: number; max?: number; error?: string } {
  const minText = minRaw.trim();
  const maxText = maxRaw.trim();

  let min: number | undefined;
  let max: number | undefined;

  if (minText !== '') {
    if (!/^\d+$/.test(minText)) {
      return { error: 'Giá tối thiểu phải là số nguyên không âm.' };
    }
    min = Number(minText);
    if (!Number.isSafeInteger(min) || min > MAX_PRICE_BOUND) {
      return { error: 'Giá tối thiểu vượt quá giới hạn cho phép (200.000.000đ).' };
    }
  }

  if (maxText !== '') {
    if (!/^\d+$/.test(maxText)) {
      return { error: 'Giá tối đa phải là số nguyên dương.' };
    }
    max = Number(maxText);
    if (!Number.isSafeInteger(max) || max < 1 || max > MAX_PRICE_BOUND) {
      return { error: 'Giá tối đa phải từ 1đ đến 200.000.000đ.' };
    }
  }

  if (min !== undefined && max !== undefined && min > max) {
    return { error: 'Giá tối thiểu không được lớn hơn giá tối đa.' };
  }

  return { min, max };
}

export function appendSkippedId(
  current: readonly string[],
  dishId: string,
  limit: number = MAX_SKIPPED_IDS,
): string[] {
  const deduped = current.filter((id) => id !== dishId);
  deduped.push(dishId);
  if (deduped.length <= limit) {
    return deduped;
  }
  return deduped.slice(deduped.length - limit);
}

export function isSafeHttpsUrl(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
