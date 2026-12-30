import assert from 'node:assert/strict';
import test from 'node:test';
import { nextShuffledIndex, SPIN_SFX_URLS } from '../src/utils/audio.ts';

test('nextShuffledIndex handles empty and single-item edge cases', () => {
  assert.deepEqual(nextShuffledIndex([], 0, null), { index: -1, nextQueue: [] });
  assert.deepEqual(nextShuffledIndex([], 1, 0), { index: 0, nextQueue: [] });
});

test('nextShuffledIndex visits every sound once per cycle and never repeats consecutively', () => {
  const count = SPIN_SFX_URLS.length;
  let queue: number[] = [];
  let last: number | null = null;
  let prev: number | null = null;

  for (let cycle = 0; cycle < 10; cycle += 1) {
    const seen = new Set<number>();
    for (let step = 0; step < count; step += 1) {
      const res = nextShuffledIndex(queue, count, last);
      assert.ok(res.index >= 0 && res.index < count);
      assert.ok(!seen.has(res.index), `duplicate index ${res.index} inside cycle ${cycle}`);
      if (prev !== null) {
        assert.notEqual(res.index, prev, `consecutive duplicate ${res.index} at cycle ${cycle}`);
      }
      seen.add(res.index);
      queue = res.nextQueue;
      last = res.index;
      prev = res.index;
    }
    assert.equal(seen.size, count);
  }
});

test('nextShuffledIndex avoids repeating lastIndex even with adversarial deterministic RNG', () => {
  // With rng returning 0, Fisher-Yates shifts [0,1,2,3] -> [1,2,3,0].
  // Passing lastIndex = 1 forces a swap at the boundary so index !== 1.
  const forced = nextShuffledIndex([], 4, 1, () => 0);
  assert.notEqual(forced.index, 1);
  assert.equal(forced.nextQueue.length, 3);
  const all = new Set([forced.index, ...forced.nextQueue]);
  assert.deepEqual(all, new Set([0, 1, 2, 3]));
});
