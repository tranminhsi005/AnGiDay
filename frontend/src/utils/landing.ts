export const DEFAULT_MARQUEE_DISHES: string[] = [
  'Phở bò tái',
  'Cơm tấm sườn bì chả',
  'Bún bò Huế',
  'Gà rán giòn',
  'Bò bít tết bơ tỏi',
  'Chân gà trứng non sốt Thái',
  'Trà sữa khoai môn',
  'Bánh mì chảo',
  'Bún đậu mắm tôm',
  'Hủ tiếu Nam Vang',
  'Lẩu Thái chua cay',
  'Bánh xèo miền Tây',
  'Cà phê sữa đá',
  'Trà đào cam sả',
  'Mì Quảng',
  'Bún chả Hà Nội',
];

const MIN_MARQUEE_ITEMS = 10;
const MAX_MARQUEE_ITEMS = 24;

export function buildMarqueeItems(dishes: ReadonlyArray<{ name: string }>): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const dish of dishes) {
    const trimmed = dish.name.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase('vi-VN');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
    if (unique.length >= MAX_MARQUEE_ITEMS) break;
  }

  if (unique.length === 0) {
    return [...DEFAULT_MARQUEE_DISHES];
  }

  if (unique.length < MIN_MARQUEE_ITEMS) {
    for (const fallback of DEFAULT_MARQUEE_DISHES) {
      const key = fallback.toLocaleLowerCase('vi-VN');
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(fallback);
      if (unique.length >= MIN_MARQUEE_ITEMS) break;
    }
  }

  return unique;
}
