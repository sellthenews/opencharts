// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * US Treasury par yields. The numbers come from the Treasury's own daily yield
 * curve, which is a US government work. The browser asks the Swapwick Worker,
 * and the Worker caches the CSV, so the chart does not hit Treasury on every view.
 */

import { getStocksProxyUrl } from '../config';
import { aggregateCandles } from './aggregate';
import { fetchJson } from './http';
import { sourceIntervalFor } from './intervals';
import type { Candle, CandleQuery, DataSource, IntervalId, PairId, Ticker } from './types';

const STOCKS_PROXY_UNCONFIGURED = 'Stock data proxy not configured yet';

export const TREASURY_PAIRS = [
  { id: 'US2Y', label: 'US 2Y yield', column: '2 Yr' },
  { id: 'US10Y', label: 'US 10Y yield', column: '10 Yr' },
  { id: 'US30Y', label: 'US 30Y yield', column: '30 Yr' },
] as const;

interface YieldBook {
  series: Record<string, Array<{ time: number; close: number }>>;
}

function proxyBase(): string {
  const base = getStocksProxyUrl();
  if (!base) throw new Error(STOCKS_PROXY_UNCONFIGURED);
  return base;
}

let bookPromise: Promise<YieldBook> | null = null;

function loadBook(): Promise<YieldBook> {
  if (!bookPromise) {
    bookPromise = fetchJson<YieldBook>(`${proxyBase()}/treasury/yields`).catch((err) => {
      bookPromise = null;
      throw err;
    });
  }
  return bookPromise;
}

function toCandles(points: Array<{ time: number; close: number }>): Candle[] {
  return points
    .filter((p) => Number.isFinite(p.time) && Number.isFinite(p.close))
    .map((p) => ({ time: p.time, open: p.close, high: p.close, low: p.close, close: p.close, volume: 0 }))
    .sort((a, b) => a.time - b.time);
}

export const treasury: DataSource = {
  id: 'treasury',
  name: 'US Treasury',
  pairs: TREASURY_PAIRS.map((p) => ({ id: p.id, label: p.label, native: p.id })),
  nativeIntervals: ['1D'],
  async fetchCandles(pairId: PairId, interval: IntervalId, opts?: CandleQuery): Promise<Candle[]> {
    const srcId = sourceIntervalFor(this.nativeIntervals, interval);
    if (!srcId) throw new Error(`Treasury yields are published once a day (${interval})`);
    const book = await loadBook();
    const points = book.series?.[pairId];
    if (!points?.length) throw new Error('Treasury: no yield for this maturity. The Worker may still need the latest deploy.');
    let candles = toCandles(points);
    if (srcId !== interval) candles = aggregateCandles(candles, interval);
    if (opts?.before !== undefined) candles = candles.filter((c) => c.time < opts.before!);
    if (opts?.limit && candles.length > opts.limit) candles = candles.slice(-opts.limit);
    return candles;
  },
  async fetchTicker(pairId: PairId): Promise<Ticker> {
    const candles = await this.fetchCandles(pairId, '1D');
    const last = candles.at(-1);
    const prev = candles.at(-2);
    if (!last) throw new Error('Treasury: no last yield');
    const change = prev && prev.close ? ((last.close - prev.close) / prev.close) * 100 : null;
    return { last: last.close, change24hPct: change };
  },
};
