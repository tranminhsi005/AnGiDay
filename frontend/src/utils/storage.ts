import type { AvoidPrefs } from '../types.ts';

export const AVOID_STORAGE_KEY = 'an_gi_gio_avoid_v1';

export const DEFAULT_AVOID_PREFS: AvoidPrefs = {
  noSeafood: false,
  noSpicy: false,
  vegetarian: false,
};

export function loadAvoidPrefs(): AvoidPrefs {
  try {
    const raw = window.localStorage.getItem(AVOID_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AVOID_PREFS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_AVOID_PREFS };
    }
    const obj = parsed as Record<string, unknown>;
    return {
      noSeafood: obj.noSeafood === true,
      noSpicy: obj.noSpicy === true,
      vegetarian: obj.vegetarian === true,
    };
  } catch {
    return { ...DEFAULT_AVOID_PREFS };
  }
}

export function saveAvoidPrefs(prefs: AvoidPrefs): void {
  try {
    window.localStorage.setItem(AVOID_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Bỏ qua lỗi quota hoặc trình duyệt chặn localStorage.
  }
}
