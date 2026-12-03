// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  approximateDelta,
  binanceTakerDelta,
  buildSwapwickCvd,
  cvdPeriodId,
  defaultCvdReset,
  resetCvdCacheForTests,
} from '../src/indicators/swapwick-cvd.ts';
import type { Candle } from '../src/sources/types.ts';

function bar(time: number, volume = 10, takerBuyBase?: number): Candle {
  const candle: Candle = { time, open: 10, high: 12, low: 8, close: 11, volume };
  if (takerBuyBase != null) candle.takerBuyBase = takerBuyBase;
  return candle;
}

test('Binance taker-buy delta is twice the taker buy minus total volume', () => {
  assert.equal(binanceTakerDelta(10, 7), 4);
  assert.equal(binanceTakerDelta(10, 3), -4);
  assert.equal(binanceTakerDelta(0, 0), 0);
});

test('approximate delta uses the close position and is zero when high equals low', () => {
  const up: Candle = { time: 1, open: 1, high: 10, low: 0, close: 10, volume: 5 };
  assert.equal(approximateDelta(up), 5);
  const down: Candle = { time: 1, open: 9, high: 10, low: 0, close: 0, volume: 5 };
  assert.equal(approximateDelta(down), -5);
  const mid: Candle = { time: 1, open: 5, high: 10, low: 0, close: 5, volume: 8 };
  assert.equal(approximateDelta(mid), 0);
  const flat: Candle = { time: 1, open: 4, high: 4, low: 4, close: 4, volume: 9 };
  assert.equal(approximateDelta(flat), 0);
});

test('session, week and month resets restart CVD at the period boundary', () => {
  const sunday = Date.UTC(2024, 0, 7, 23, 0, 0) / 1000;
  const monday = Date.UTC(2024, 0, 8, 1, 0, 0) / 1000;
  const february = Date.UTC(2024, 1, 1, 0, 0, 0) / 1000;
  const candles = [bar(sunday, 10, 8), bar(monday, 10, 8), bar(february, 10, 4)];

  resetCvdCacheForTests();
  const session = buildSwapwickCvd(candles, 'session', false, null, false);
  assert.equal(session.exact, true);
  assert.equal(session.bars[0]!.close, 6);
  assert.equal(session.bars[0]!.reset, false);
  assert.equal(session.bars[1]!.reset, true);
  assert.equal(session.bars[1]!.open, 0);
  assert.equal(session.bars[1]!.close, 6);
  assert.equal(session.bars[2]!.reset, true);
  assert.notEqual(cvdPeriodId(sunday, 'session'), cvdPeriodId(monday, 'session'));

  resetCvdCacheForTests();
  const week = buildSwapwickCvd(candles, 'week', false, null, false);
  assert.equal(week.bars[1]!.reset, true);
  assert.equal(week.bars[1]!.open, 0);
  assert.notEqual(cvdPeriodId(sunday, 'week'), cvdPeriodId(monday, 'week'));
  assert.equal(week.bars[2]!.reset, true);

  resetCvdCacheForTests();
  const month = buildSwapwickCvd(candles, 'month', false, null, false);
  assert.equal(month.bars[1]!.reset, false);
  assert.equal(month.bars[1]!.open, 6);
  assert.equal(month.bars[1]!.close, 12);
  assert.equal(month.bars[2]!.reset, true);
  assert.equal(month.bars[2]!.open, 0);
  assert.equal(month.bars[2]!.delta, -2);
  assert.notEqual(cvdPeriodId(monday, 'month'), cvdPeriodId(february, 'month'));

  resetCvdCacheForTests();
  const all = buildSwapwickCvd(candles, 'none', false, null, false);
  assert.equal(all.bars.every((row) => !row.reset), true);
  assert.equal(all.bars[2]!.close, 6 + 6 + -2);

  assert.equal(defaultCvdReset('1h'), 'session');
  assert.equal(defaultCvdReset('4h'), 'session');
  assert.equal(defaultCvdReset('1D'), 'none');
  assert.equal(defaultCvdReset('3D'), 'none');
  assert.equal(defaultCvdReset('1W'), 'none');
  assert.equal(defaultCvdReset('1M'), 'none');
});

test('a live tick updates only the forming candle', () => {
  resetCvdCacheForTests();
  const start = Date.UTC(2024, 5, 3, 10, 0, 0) / 1000;
  const candles = [0, 1, 2].map((i) => bar(start + i * 3600, 10, 6));
  const first = buildSwapwickCvd(candles, 'none', false, null, false);
  const revised = candles.slice(0, 2).concat(bar(candles[2]!.time, 20, 5));
  const next = buildSwapwickCvd(revised, 'none', false, null, false);
  assert.equal(next.bars[0], first.bars[0]);
  assert.equal(next.bars[1], first.bars[1]);
  assert.equal(next.bars[2]!.delta, 2 * 5 - 20);
  assert.equal(next.bars[2]!.open, first.bars[1]!.close);
});

test('quote mode multiplies the delta by the close', () => {
  resetCvdCacheForTests();
  const candle = bar(Date.UTC(2024, 0, 2) / 1000, 10, 8);
  const quote = buildSwapwickCvd([candle], 'none', true, null, false);
  assert.equal(quote.bars[0]!.delta, 6 * candle.close);
});
