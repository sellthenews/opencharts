// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import type { Candle, CandleQuery, DataSource, IntervalId, PairId, Ticker } from './types';

/**
 * Calculated series that needed Kraken or CoinGecko are hidden.
 * Swapwick does not call those APIs. XLM/XRP is not an XRPL book.
 */

const NATIVE: IntervalId[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1D', '1W'];

export const CALC_PAIRS: ReadonlyArray<{ id: string; label: string; native: string }> = [];

function hiddenCalc(pairId: string): boolean {
  return pairId === 'XLMXRP' || pairId === 'BTC.D' || pairId === 'XRP.D';
}

export const calc: DataSource = {
  id: 'calc',
  name: 'Swapwick (calculated)',
  pairs: CALC_PAIRS,
  nativeIntervals: NATIVE,
  async fetchCandles(pairId: PairId, _interval: IntervalId, _opts?: CandleQuery): Promise<Candle[]> {
    if (hiddenCalc(pairId)) throw new Error('This calculated series is hidden. Swapwick does not use Kraken or CoinGecko.');
    throw new Error(`Calculated source: unknown pair ${pairId}`);
  },
  async fetchTicker(pairId: PairId): Promise<Ticker> {
    if (hiddenCalc(pairId)) throw new Error('This calculated series is hidden. Swapwick does not use Kraken or CoinGecko.');
    throw new Error(`Calculated source: unknown pair ${pairId}`);
  },
};
