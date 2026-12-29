import type { SpinRequestInput } from '../types.ts';
import { MAX_SKIPPED_IDS } from './format.ts';

export function buildSpinSearchParams(input: SpinRequestInput): URLSearchParams {
  const params = new URLSearchParams();
  params.set('mode', input.mode);

  if (input.tag) {
    params.set('tag', input.tag);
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
