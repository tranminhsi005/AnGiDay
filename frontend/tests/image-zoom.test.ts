import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clampPan,
  clampZoom,
  MAX_ZOOM,
  MIN_ZOOM,
  pointerDistance,
  stepZoom,
} from '../src/utils/imageZoom.ts';

test('clampZoom and stepZoom stay within 1x to 4x', () => {
  assert.equal(clampZoom(0.2), MIN_ZOOM);
  assert.equal(clampZoom(1), 1);
  assert.equal(clampZoom(2.345), 2.35);
  assert.equal(clampZoom(9), MAX_ZOOM);

  assert.equal(stepZoom(1, 0.5), 1.5);
  assert.equal(stepZoom(1, -0.5), 1);
  assert.equal(stepZoom(3.8, 0.5), 4);
});

test('clampPan resets offset at 1x and bounds dragging when zoomed', () => {
  assert.deepEqual(clampPan({ x: 120, y: -80 }, 1, { width: 400, height: 300 }), {
    x: 0,
    y: 0,
  });

  // At 2x on 400x300 stage: maxX = 200, maxY = 150
  assert.deepEqual(clampPan({ x: 500, y: -500 }, 2, { width: 400, height: 300 }), {
    x: 200,
    y: -150,
  });
  assert.deepEqual(clampPan({ x: 40, y: -30 }, 2, { width: 400, height: 300 }), {
    x: 40,
    y: -30,
  });
});

test('pointerDistance computes Euclidean distance for pinch gesture', () => {
  assert.equal(pointerDistance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});
