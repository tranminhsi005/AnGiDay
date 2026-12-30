export const BGM_TRACK_URL = '/audio/bgm.mp3';

export const SPIN_SFX_URLS: readonly string[] = [
  '/audio/sfx-1.mp3',
  '/audio/sfx-2.mp3',
  '/audio/sfx-3.mp3',
  '/audio/sfx-4.mp3',
];

export interface ShuffleResult {
  index: number;
  nextQueue: number[];
}

function shuffleIndices(count: number, rng: () => number): number[] {
  const arr = Array.from({ length: count }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Shuffle Bag: phát lần lượt hết toàn bộ danh sách âm thanh rồi mới xáo trộn lượt mới,
 * đồng thời đảm bảo phần tử đầu lượt mới không bao giờ trùng `lastIndex` của lượt trước.
 */
export function nextShuffledIndex(
  queue: readonly number[],
  count: number,
  lastIndex: number | null,
  rng: () => number = Math.random,
): ShuffleResult {
  if (count <= 0) {
    return { index: -1, nextQueue: [] };
  }
  if (count === 1) {
    return { index: 0, nextQueue: [] };
  }

  let currentQueue = queue.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < count);
  if (currentQueue.length === 0) {
    currentQueue = shuffleIndices(count, rng);
    if (lastIndex !== null && currentQueue[0] === lastIndex) {
      const swapWith = 1 + Math.floor(rng() * (count - 1));
      const tmp = currentQueue[0];
      currentQueue[0] = currentQueue[swapWith];
      currentQueue[swapWith] = tmp;
    }
  }

  const [index, ...nextQueue] = currentQueue;
  return { index, nextQueue };
}
