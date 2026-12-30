import type {
  Dish,
  DishFormDraft,
  DishFormErrors,
  DishMutationPayload,
} from '../types.ts';
import { deriveMealTimesFromHours, parseHhmmMinutes } from './format.ts';

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_DISH_PRICE = 100_000_000;
export const MAX_NAME_LENGTH = 100;

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

export function emptyDishFormDraft(): DishFormDraft {
  return {
    name: '',
    kind: 'food',
    priceMin: '',
    priceMax: '',
    tags: [],
    mealTimes: [],
    hasSeafood: null,
    isSpicy: null,
    isVegetarian: null,
    isSoup: null,
    imageUrl: null,
    mapsUrl: '',
    openTime: '',
    closeTime: '',
  };
}

export function dishToFormDraft(dish: Dish): DishFormDraft {
  return {
    name: dish.name,
    kind: dish.kind,
    priceMin: String(dish.price_min),
    priceMax: String(dish.price_max),
    tags: [...dish.tags],
    mealTimes: [...dish.meal_times],
    hasSeafood: dish.has_seafood,
    isSpicy: dish.is_spicy,
    isVegetarian: dish.is_vegetarian,
    isSoup: dish.kind === 'drink' ? false : dish.is_soup,
    imageUrl: dish.image_url,
    mapsUrl: dish.maps_url ?? '',
    openTime: dish.open_time ?? '',
    closeTime: dish.close_time ?? '',
  };
}

export function validateMapsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'Link Google Maps không đúng định dạng URL.';
  }

  if (parsed.protocol !== 'https:') {
    return 'Link Google Maps phải dùng https://.';
  }
  if (parsed.port !== '' || parsed.username !== '' || parsed.password !== '') {
    return 'Link Google Maps không hợp lệ.';
  }

  const host = parsed.hostname;
  const path = parsed.pathname;
  const isMapsPath = path === '/maps' || path.startsWith('/maps/');

  const allowed =
    host === 'maps.app.goo.gl' ||
    host === 'maps.google.com' ||
    ((host === 'google.com' ||
      host === 'www.google.com' ||
      host === 'google.com.vn' ||
      host === 'www.google.com.vn' ||
      host === 'goo.gl') &&
      isMapsPath);

  if (!allowed) {
    return 'Chỉ chấp nhận link Google Maps (maps.app.goo.gl, maps.google.com, google.com/maps, google.com.vn/maps, goo.gl/maps).';
  }
  return null;
}

export function validateImageFile(file: {
  size: number;
  type: string;
  name: string;
}): string | null {
  if (file.size <= 0) {
    return 'File ảnh trống.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Ảnh vượt quá dung lượng tối đa 20 MB.';
  }
  const typeOk = ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase());
  const extOk = ALLOWED_IMAGE_EXT.test(file.name);
  if (!typeOk && !extOk) {
    return 'Chỉ chấp nhận ảnh định dạng JPG, PNG hoặc WebP.';
  }
  return null;
}

export function validateDishForm(draft: DishFormDraft): DishFormErrors {
  const errors: DishFormErrors = {};

  const name = draft.name.trim();
  const nameLen = Array.from(name).length;
  if (nameLen === 0 || nameLen > MAX_NAME_LENGTH) {
    errors.name = 'Tên món phải từ 1 đến 100 ký tự.';
  }

  if (draft.kind !== 'food' && draft.kind !== 'drink') {
    errors.kind = 'Vui lòng chọn loại món.';
  }

  const minRaw = draft.priceMin.trim();
  const maxRaw = draft.priceMax.trim();
  if (!/^\d+$/.test(minRaw) || !/^\d+$/.test(maxRaw)) {
    errors.price = 'Giá thấp nhất và cao nhất phải là số nguyên dương.';
  } else {
    const min = Number(minRaw);
    const max = Number(maxRaw);
    if (
      !Number.isSafeInteger(min) ||
      !Number.isSafeInteger(max) ||
      min <= 0 ||
      min > max ||
      max > MAX_DISH_PRICE
    ) {
      errors.price = 'Giá phải thỏa: 0 < giá thấp nhất ≤ giá cao nhất ≤ 100.000.000đ.';
    }
  }

  if (draft.tags.length === 0) {
    errors.tags = 'Vui lòng chọn ít nhất 1 dịp.';
  }

  const openRaw = draft.openTime.trim();
  const closeRaw = draft.closeTime.trim();
  let hasValidHours = false;
  if (openRaw !== '' || closeRaw !== '') {
    if (openRaw === '' || closeRaw === '') {
      errors.openingHours = 'Vui lòng nhập đủ cả giờ mở cửa và giờ đóng cửa.';
    } else {
      const openMin = parseHhmmMinutes(openRaw);
      const closeMin = parseHhmmMinutes(closeRaw);
      if (openMin === null || closeMin === null) {
        errors.openingHours = 'Giờ phải theo định dạng HH:MM (ví dụ 07:30).';
      } else if (openMin === closeMin) {
        errors.openingHours =
          'Giờ mở cửa và giờ đóng cửa không được trùng nhau (mở cả ngày hãy chọn 00:00 đến 23:59).';
      } else {
        hasValidHours = true;
      }
    }
  }

  if (!hasValidHours && draft.mealTimes.length === 0) {
    errors.mealTimes = 'Vui lòng chọn ít nhất 1 khung giờ (hoặc nhập giờ mở/đóng cửa).';
  }

  if (draft.hasSeafood === null) {
    errors.hasSeafood = 'Vui lòng chọn Có hoặc Không.';
  }
  if (draft.isSpicy === null) {
    errors.isSpicy = 'Vui lòng chọn Có hoặc Không.';
  }
  if (draft.isVegetarian === null) {
    errors.isVegetarian = 'Vui lòng chọn Có hoặc Không.';
  } else if (draft.hasSeafood === true && draft.isVegetarian === true) {
    errors.isVegetarian = 'Không được vừa chọn "Chay" vừa chọn "Có hải sản".';
  }

  if (draft.kind === 'food' && draft.isSoup === null) {
    errors.isSoup = 'Vui lòng chọn Có hoặc Không cho món ăn.';
  }

  const mapsErr = validateMapsUrl(draft.mapsUrl);
  if (mapsErr) {
    errors.mapsUrl = mapsErr;
  }

  return errors;
}

export function buildDishPayload(draft: DishFormDraft): DishMutationPayload {
  const maps = draft.mapsUrl.trim();
  const openRaw = draft.openTime.trim();
  const closeRaw = draft.closeTime.trim();
  const derivedMeals =
    openRaw !== '' && closeRaw !== '' ? deriveMealTimesFromHours(openRaw, closeRaw) : [];
  const hasHours = derivedMeals.length > 0;

  return {
    name: draft.name.trim(),
    kind: draft.kind,
    price_min: Number(draft.priceMin.trim()),
    price_max: Number(draft.priceMax.trim()),
    tags: [...new Set(draft.tags)],
    meal_times: hasHours ? derivedMeals : [...new Set(draft.mealTimes)],
    has_seafood: draft.hasSeafood === true,
    is_spicy: draft.isSpicy === true,
    is_vegetarian: draft.isVegetarian === true,
    is_soup: draft.kind === 'drink' ? false : draft.isSoup === true,
    image_url: draft.imageUrl ? draft.imageUrl.trim() : null,
    maps_url: maps === '' ? null : maps,
    open_time: hasHours ? openRaw : null,
    close_time: hasHours ? closeRaw : null,
  };
}
