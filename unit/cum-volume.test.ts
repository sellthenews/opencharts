// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { cumulativeVolume } from '../src/indicators/math.ts';
import type { Candle } from '../src/sources/types.ts';

function candle(time: number, volume: number): Candle {
  return { time, open: 1, high: 2, low: 0.5, close: 1.5, volume };
}

test('cumulative volume adds each column and can restart on a new day', () => {
  const day = 86_400;
  const bars = cumulativeVolume(
    [candle(0, 10), candle(60, 5), candle(day, 7)],
    'session',
  );
  assert.deepEqual(bars.map((bar) => bar.value), [10, 15, 7]);
  const running = cumulativeVolume(
    [candle(0, 10), candle(60, 5), candle(day, 7)],
    'none',
  );
  assert.deepEqual(running.map((bar) => bar.value), [10, 15, 22]);
});
