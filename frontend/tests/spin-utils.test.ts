import assert from 'node:assert/strict';
import test from 'node:test';

import { isRainingFromWeather } from '../src/api/weather.ts';
import {
  appendSkippedId,
  formatVnd,
  formatVndRange,
  getCurrentMealTime,
  isSafeHttpsUrl,
  validatePriceRange,
} from '../src/utils/format.ts';
import {
  buildSpinSearchParams,
  resolveSpinNowMin,
  toggleTagSelection,
} from '../src/utils/spinQuery.ts';

test('getCurrentMealTime maps exact boundary hours according to spec', () => {
  const at = (h: number, m: number) => new Date(2026, 0, 1, h, m, 0);
  assert.equal(getCurrentMealTime(at(4, 59)), 'late');
  assert.equal(getCurrentMealTime(at(5, 0)), 'morning');
  assert.equal(getCurrentMealTime(at(10, 59)), 'morning');
  assert.equal(getCurrentMealTime(at(11, 0)), 'noon');
  assert.equal(getCurrentMealTime(at(15, 59)), 'noon');
  assert.equal(getCurrentMealTime(at(16, 0)), 'evening');
  assert.equal(getCurrentMealTime(at(21, 59)), 'evening');
  assert.equal(getCurrentMealTime(at(22, 0)), 'late');
  assert.equal(getCurrentMealTime(at(0, 0)), 'late');
});

test('isRainingFromWeather matches precipitation and WMO code ranges', () => {
  assert.equal(isRainingFromWeather(0.1, 0), true);
  assert.equal(isRainingFromWeather(0, 51), true);
  assert.equal(isRainingFromWeather(0, 67), true);
  assert.equal(isRainingFromWeather(0, 80), true);
  assert.equal(isRainingFromWeather(0, 82), true);
  assert.equal(isRainingFromWeather(0, 95), true);
  assert.equal(isRainingFromWeather(0, 99), true);

  assert.equal(isRainingFromWeather(0, 0), false);
  assert.equal(isRainingFromWeather(0, 3), false);
  assert.equal(isRainingFromWeather(0, 45), false);
  assert.equal(isRainingFromWeather(0, 50), false);
  assert.equal(isRainingFromWeather(0, 68), false);
  assert.equal(isRainingFromWeather(0, 79), false);
  assert.equal(isRainingFromWeather(0, 83), false);
  assert.equal(isRainingFromWeather(0, 94), false);
});

test('formatVnd and formatVndRange format Vietnamese currency cleanly', () => {
  assert.equal(formatVnd(45000), '45.000đ');
  assert.equal(formatVnd(1200000), '1.200.000đ');
  assert.equal(formatVndRange(30000, 30000), '30.000đ');
  assert.equal(formatVndRange(45000, 75000), '45.000đ – 75.000đ');
});

test('validatePriceRange accepts valid bounds and rejects invalid input', () => {
  assert.deepEqual(validatePriceRange('', ''), { min: undefined, max: undefined });
  assert.deepEqual(validatePriceRange('50000', '100000'), { min: 50000, max: 100000 });
  assert.deepEqual(validatePriceRange('0', '50000'), { min: 0, max: 50000 });
  assert.ok(validatePriceRange('100000', '50000').error);
  assert.ok(validatePriceRange('-1', '').error);
  assert.ok(validatePriceRange('', '0').error);
  assert.ok(validatePriceRange('abc', '').error);
  assert.ok(validatePriceRange('', '200000001').error);
});

test('appendSkippedId deduplicates and caps list length at 100', () => {
  assert.deepEqual(appendSkippedId(['a', 'b'], 'a'), ['b', 'a']);
  const full = Array.from({ length: 100 }, (_, i) => `id-${i}`);
  const next = appendSkippedId(full, 'id-100');
  assert.equal(next.length, 100);
  assert.equal(next[0], 'id-1');
  assert.equal(next[99], 'id-100');
});

test('isSafeHttpsUrl only permits https URLs', () => {
  assert.equal(isSafeHttpsUrl('https://maps.app.goo.gl/abc'), true);
  assert.equal(isSafeHttpsUrl('http://maps.google.com/?q=pho'), false);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpsUrl(null), false);
});

test('toggleTagSelection adds, removes, and preserves order', () => {
  assert.deepEqual(toggleTagSelection([], 'hen-ho'), ['hen-ho']);
  assert.deepEqual(toggleTagSelection(['hen-ho'], 'an-vat'), ['hen-ho', 'an-vat']);
  assert.deepEqual(toggleTagSelection(['hen-ho', 'an-vat'], 'hen-ho'), ['an-vat']);
  assert.deepEqual(toggleTagSelection(['hen-ho'], '   '), ['hen-ho']);
});

test('resolveSpinNowMin returns minute only when selected meal is current meal', () => {
  const evening1858 = new Date(2026, 11, 30, 18, 58, 0);
  assert.equal(resolveSpinNowMin('evening', evening1858), 1138);
  assert.equal(resolveSpinNowMin('morning', evening1858), undefined);
  assert.equal(resolveSpinNowMin('noon', evening1858), undefined);
  assert.equal(resolveSpinNowMin(null, evening1858), undefined);
});

test('buildSpinSearchParams serializes combo, multi-tags, filters, reroll and skipped list', () => {
  const qs = buildSpinSearchParams({
    mode: 'combo',
    tags: ['hen-ho', 'an-vat', 'hen-ho'],
    min: 50000,
    max: 120000,
    meal: 'noon',
    nowMin: 750,
    rain: true,
    avoid: { noSeafood: true, noSpicy: false, vegetarian: true },
    skipped: ['u1', 'u2'],
    currentFood: 'f1',
    currentDrink: 'd1',
    reroll: 'food',
  });

  assert.equal(qs.get('mode'), 'combo');
  assert.equal(qs.get('tags'), 'hen-ho,an-vat');
  assert.equal(qs.get('tag'), null);
  assert.equal(qs.get('min'), '50000');
  assert.equal(qs.get('max'), '120000');
  assert.equal(qs.get('meal'), 'noon');
  assert.equal(qs.get('now_min'), '750');
  assert.equal(qs.get('rain'), 'true');
  assert.equal(qs.get('no_seafood'), 'true');
  assert.equal(qs.get('no_spicy'), null);
  assert.equal(qs.get('vegetarian'), 'true');
  assert.equal(qs.get('skipped'), 'u1,u2');
  assert.equal(qs.get('current_food'), 'f1');
  assert.equal(qs.get('current_drink'), 'd1');
  assert.equal(qs.get('reroll'), 'food');

  const minimal = buildSpinSearchParams({
    mode: 'food',
    tags: [],
    meal: null,
    rain: false,
    avoid: { noSeafood: false, noSpicy: false, vegetarian: false },
    skipped: [],
  });
  assert.equal(minimal.toString(), 'mode=food');
});
