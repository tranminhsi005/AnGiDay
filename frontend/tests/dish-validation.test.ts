import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildDishPayload,
  emptyDishFormDraft,
  validateDishForm,
  validateImageFile,
  validateMapsUrl,
} from '../src/utils/dishValidation.ts';

function validDraft() {
  return {
    ...emptyDishFormDraft(),
    name: '  Phở bò tái  ',
    kind: 'food' as const,
    priceMin: '40000',
    priceMax: '65000',
    tags: ['an-no', 'an-no'],
    mealTimes: ['morning' as const],
    hasSeafood: false,
    isSpicy: false,
    isVegetarian: false,
    isSoup: true,
    mapsUrl: 'https://maps.app.goo.gl/abc123',
  };
}

test('validateMapsUrl allows exact Google Maps domains and rejects lookalikes', () => {
  assert.equal(validateMapsUrl(''), null);
  assert.equal(validateMapsUrl('https://maps.app.goo.gl/abc'), null);
  assert.equal(validateMapsUrl('https://maps.google.com/?q=pho'), null);
  assert.equal(validateMapsUrl('https://www.google.com/maps/place/x'), null);
  assert.equal(validateMapsUrl('https://google.com.vn/maps'), null);
  assert.equal(validateMapsUrl('https://goo.gl/maps/xyz'), null);

  assert.ok(validateMapsUrl('http://maps.app.goo.gl/abc'));
  assert.ok(validateMapsUrl('https://maps.google.com.evil.com/'));
  assert.ok(validateMapsUrl('https://www.google.com/search?q=maps'));
  assert.ok(validateMapsUrl('https://goo.gl/abc'));
  assert.ok(validateMapsUrl('https://maps.app.goo.gl:8443/abc'));
});

test('validateImageFile checks 20 MB limit and allowed formats', () => {
  assert.equal(
    validateImageFile({ size: 5 * 1024 * 1024, type: 'image/jpeg', name: 'pho.jpg' }),
    null,
  );
  assert.equal(
    validateImageFile({ size: 20 * 1024 * 1024, type: 'image/webp', name: 'tra.webp' }),
    null,
  );
  assert.ok(validateImageFile({ size: 0, type: 'image/png', name: 'empty.png' }));
  assert.ok(
    validateImageFile({ size: 20 * 1024 * 1024 + 1, type: 'image/png', name: 'big.png' }),
  );
  assert.ok(validateImageFile({ size: 1000, type: 'image/gif', name: 'anim.gif' }));
});

test('validateDishForm requires explicit Yes/No and forbids vegetarian + seafood', () => {
  const emptyErrors = validateDishForm(emptyDishFormDraft());
  assert.ok(emptyErrors.name);
  assert.ok(emptyErrors.price);
  assert.ok(emptyErrors.tags);
  assert.ok(emptyErrors.mealTimes);
  assert.ok(emptyErrors.hasSeafood);
  assert.ok(emptyErrors.isSpicy);
  assert.ok(emptyErrors.isVegetarian);
  assert.ok(emptyErrors.isSoup);

  assert.deepEqual(validateDishForm(validDraft()), {});

  const conflict = { ...validDraft(), isVegetarian: true, hasSeafood: true };
  assert.ok(validateDishForm(conflict).isVegetarian);

  const longName = { ...validDraft(), name: 'a'.repeat(101) };
  assert.ok(validateDishForm(longName).name);

  const badPrice = { ...validDraft(), priceMin: '70000', priceMax: '40000' };
  assert.ok(validateDishForm(badPrice).price);

  const drinkDraft = { ...validDraft(), kind: 'drink' as const, isSoup: null };
  assert.deepEqual(validateDishForm(drinkDraft), {});
  assert.equal(buildDishPayload(drinkDraft).is_soup, false);

  const halfHours = { ...validDraft(), openTime: '08:00', closeTime: '' };
  assert.ok(validateDishForm(halfHours).openingHours);

  const equalHours = { ...validDraft(), openTime: '08:00', closeTime: '08:00' };
  assert.ok(validateDishForm(equalHours).openingHours);

  const withHours = {
    ...validDraft(),
    mealTimes: [],
    openTime: '10:30',
    closeTime: '14:00',
  };
  assert.deepEqual(validateDishForm(withHours), {});
  const hoursPayload = buildDishPayload(withHours);
  assert.equal(hoursPayload.open_time, '10:30');
  assert.equal(hoursPayload.close_time, '14:00');
  assert.deepEqual(hoursPayload.meal_times, ['morning', 'noon']);
});

test('buildDishPayload trims name, deduplicates tags, and normalizes optional URLs', () => {
  const payload = buildDishPayload({ ...validDraft(), mapsUrl: '   ' });
  assert.equal(payload.name, 'Phở bò tái');
  assert.deepEqual(payload.tags, ['an-no']);
  assert.equal(payload.maps_url, null);
  assert.equal(payload.image_url, null);
  assert.equal(payload.open_time, null);
  assert.equal(payload.close_time, null);
});
