import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMarqueeItems,
  computeStoryProgress,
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

test('computeStoryProgress handles boundaries and invalid scrollable height', () => {
  assert.deepEqual(computeStoryProgress(200, 4000, 1000, 4), {
    progress: 0,
    actIndex: 0,
    actProgress: 0,
  });

  assert.deepEqual(computeStoryProgress(0, 4000, 1000, 4), {
    progress: 0,
    actIndex: 0,
    actProgress: 0,
  });

  const end = computeStoryProgress(-5000, 4000, 1000, 4);
  assert.equal(end.actIndex, 3);
  assert.ok(end.progress > 0.99 && end.progress < 1);
  assert.ok(end.actProgress > 0.99 && end.actProgress <= 1);

  assert.deepEqual(computeStoryProgress(-100, 800, 1000, 4), {
    progress: 0,
    actIndex: 0,
    actProgress: 0,
  });
});

test('computeStoryProgress maps middle of each act accurately', () => {
  // scrollable = 4000 - 1000 = 3000; each act spans 750px
  const act0 = computeStoryProgress(-375, 4000, 1000, 4);
  assert.equal(act0.actIndex, 0);
  assert.ok(Math.abs(act0.actProgress - 0.5) < 0.001);

  const act1 = computeStoryProgress(-1125, 4000, 1000, 4);
  assert.equal(act1.actIndex, 1);
  assert.ok(Math.abs(act1.actProgress - 0.5) < 0.001);

  const act2 = computeStoryProgress(-1875, 4000, 1000, 4);
  assert.equal(act2.actIndex, 2);
  assert.ok(Math.abs(act2.actProgress - 0.5) < 0.001);

  const act3 = computeStoryProgress(-2625, 4000, 1000, 4);
  assert.equal(act3.actIndex, 3);
  assert.ok(Math.abs(act3.actProgress - 0.5) < 0.001);
});
