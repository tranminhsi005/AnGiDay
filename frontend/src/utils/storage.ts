import type { AvoidPrefs } from '../types.ts';

export const AVOID_STORAGE_KEY = 'an_gi_gio_avoid_v1';
export const THEME_STORAGE_KEY = 'an_gi_gio_theme_v1';
export const AUDIO_STORAGE_KEY = 'an_gi_gio_audio_v1';

export type ThemePreference = 'light' | 'dark' | null;

export interface AudioPrefs {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
}

export const DEFAULT_AUDIO_PREFS: AudioPrefs = {
  bgmEnabled: true,
  sfxEnabled: true,
};

export function loadAudioPrefs(): AudioPrefs {
  try {
    const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_PREFS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_AUDIO_PREFS };
    }
    const obj = parsed as Record<string, unknown>;
    return {
      bgmEnabled: obj.bgmEnabled !== false,
      sfxEnabled: obj.sfxEnabled !== false,
    };
  } catch {
    return { ...DEFAULT_AUDIO_PREFS };
  }
}

export function saveAudioPrefs(prefs: AudioPrefs): void {
  try {
    window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Bỏ qua lỗi quota hoặc trình duyệt chặn localStorage.
  }
}

export const DEFAULT_AVOID_PREFS: AvoidPrefs = {
  noSeafood: false,
  noSpicy: false,
  vegetarian: false,
};

export function loadThemePreference(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === 'light' || raw === 'dark' ? raw : null;
  } catch {
    return null;
  }
}

export function saveThemePreference(theme: ThemePreference): void {
  try {
    if (theme === null) {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  } catch {
    // Bỏ qua lỗi quota hoặc trình duyệt chặn localStorage.
  }
}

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
