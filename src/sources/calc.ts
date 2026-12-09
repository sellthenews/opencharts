// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { ratioCandles } from './calc-math';
import { kraken } from './kraken';
import type { Candle, CandleQuery, DataSource, IntervalId, PairId, Ticker } from './types';

/**
 * Calculated series. Dominance (BTC.D / XRP.D) used CoinGecko and is hidden:
 * Swapwick does not call CoinGecko. XLM/XRP remains a ratio of two books.
 */

const NATIVE: IntervalId[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1D', '1W'];

export const CALC_PAIRS = [{ id: 'XLMXRP', label: 'XLM/XRP', native: 'XLMXRP' }] as const;

function dominanceHidden(pairId: string): boolean {
  return pairId === 'BTC.D' || pairId === 'XRP.D';
}

async function ratioTicker(): Promise<Ticker> {
  const [a, b] = await Promise.all([kraken.fetchTicker('XLMUSD'), kraken.fetchTicker('XRPUSD')]);
  const last = a.last / b.last;
  let change24hPct: number | null = null;
  if (a.change24hPct != null && b.change24hPct != null) {
    change24hPct = ((1 + a.change24hPct / 100) / (1 + b.change24hPct / 100) - 1) * 100;
  }
  return { last, change24hPct };
}

export const calc: DataSource = {
  id: 'calc',
  name: 'Swapwick (calculated)',
  pairs: CALC_PAIRS,
  nativeIntervals: NATIVE,
  async fetchCandles(pairId: PairId, interval: IntervalId, opts?: CandleQuery): Promise<Candle[]> {
    if (pairId === 'XLMXRP') {
      if (opts?.before !== undefined) return [];
      const [a, b] = await Promise.all([kraken.fetchCandles('XLMUSD', interval, opts), kraken.fetchCandles('XRPUSD', interval, opts)]);
      return ratioCandles(a, b);
    }
    if (dominanceHidden(pairId)) throw new Error('Dominance charts are hidden. Swapwick does not call CoinGecko.');
    throw new Error(`Calculated source: unknown pair ${pairId}`);
  },
  async fetchTicker(pairId: PairId): Promise<Ticker> {
    if (pairId === 'XLMXRP') return ratioTicker();
    if (dominanceHidden(pairId)) throw new Error('Dominance charts are hidden. Swapwick does not call CoinGecko.');
    throw new Error(`Calculated source: unknown pair ${pairId}`);
  },
};
