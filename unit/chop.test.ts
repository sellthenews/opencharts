// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { choppiness } from '../src/indicators/math.ts';
import type { Candle } from '../src/sources/types.ts';

function candle(i: number, close: number, span = 1): Candle {
  return { time: 1_700_000_000 + i * 86400, open: close, high: close + span, low: close - span, close, volume: 1 };
}

test('choppiness stays between 0 and 100', () => {
  const flat = Array.from({ length: 40 }, (_, i) => candle(i, 10, 0.2));
  const trend = Array.from({ length: 40 }, (_, i) => candle(i, 10 + i, 0.4));
  for (const point of [...choppiness(flat, 14), ...choppiness(trend, 14)]) {
    assert.ok(point.value >= 0 && point.value <= 100);
  }
  const flatLast = choppiness(flat, 14).at(-1)!.value;
  const trendLast = choppiness(trend, 14).at(-1)!.value;
  assert.ok(flatLast > trendLast);
});
