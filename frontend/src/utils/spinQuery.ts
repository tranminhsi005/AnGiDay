import type { MealTime, SpinRequestInput } from '../types.ts';
import { getCurrentMealTime, MAX_SKIPPED_IDS } from './format.ts';

export function resolveSpinNowMin(
  selectedMeal: MealTime | null,
  now: Date = new Date(),
): number | undefined {
  if (selectedMeal === null || selectedMeal !== getCurrentMealTime(now)) {
    return undefined;
  }
  return now.getHours() * 60 + now.getMinutes();
}

export function toggleTagSelection(current: string[], slug: string): string[] {
  const trimmed = slug.trim();
  if (!trimmed) return current;
  return current.includes(trimmed)
    ? current.filter((item) => item !== trimmed)
    : [...current, trimmed];
}

export function normalizeTagList(tags: string[]): string[] {
  const unique: string[] = [];
  for (const raw of tags) {
    const slug = raw.trim();
    if (!slug || unique.includes(slug)) continue;
    unique.push(slug);
  }
  return unique;
}

export function buildSpinSearchParams(input: SpinRequestInput): URLSearchParams {
  const params = new URLSearchParams();
  params.set('mode', input.mode);

  const uniqueTags = normalizeTagList(input.tags);
  if (uniqueTags.length > 0) {
    params.set('tags', uniqueTags.join(','));
  }
  if (input.min !== undefined) {
    params.set('min', String(input.min));
  }
  if (input.max !== undefined) {
    params.set('max', String(input.max));
  }
  if (input.meal) {
    params.set('meal', input.meal);
  }
  if (
    input.nowMin !== undefined &&
    Number.isInteger(input.nowMin) &&
    input.nowMin >= 0 &&
    input.nowMin <= 1439
  ) {
    params.set('now_min', String(input.nowMin));
  }
  if (input.rain) {
    params.set('rain', 'true');
  }
  if (input.avoid.noSeafood) {
    params.set('no_seafood', 'true');
  }
  if (input.avoid.noSpicy) {
    params.set('no_spicy', 'true');
  }
  if (input.avoid.vegetarian) {
    params.set('vegetarian', 'true');
  }

  if (input.skipped.length > 0) {
    const trimmed = input.skipped.slice(-MAX_SKIPPED_IDS);
    params.set('skipped', trimmed.join(','));
  }

  if (input.currentFood) {
    params.set('current_food', input.currentFood);
  }
  if (input.currentDrink) {
    params.set('current_drink', input.currentDrink);
  }
  if (input.reroll) {
    params.set('reroll', input.reroll);
  }

  return params;
}
