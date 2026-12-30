import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMarqueeItems,
  DEFAULT_MARQUEE_DISHES,
} from '../src/utils/landing.ts';

test('buildMarqueeItems falls back when empty or whitespace-only', () => {
  assert.deepEqual(buildMarqueeItems([]), DEFAULT_MARQUEE_DISHES);
  assert.deepEqual(buildMarqueeItems([{ name: '   ' }, { name: '' }]), DEFAULT_MARQUEE_DISHES);
});

test('buildMarqueeItems deduplicates case-insensitively and pads to smooth length', () => {
  const items = buildMarqueeItems([
    { name: ' Phở bò tái ' },
    { name: 'phở bò tái' },
    { name: 'Cơm gà xối mỡ' },
  ]);
  assert.equal(items[0], 'Phở bò tái');
  assert.equal(items[1], 'Cơm gà xối mỡ');
  assert.ok(items.length >= 10);
  const uniqueKeys = new Set(items.map((x) => x.toLocaleLowerCase('vi-VN')));
  assert.equal(uniqueKeys.size, items.length);
});

test('buildMarqueeItems caps length at 24', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ name: `Món số ${i + 1}` }));
  assert.equal(buildMarqueeItems(many).length, 24);
});
