// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { dex } from './dex';
import { calc } from './calc';
import type { DataSource } from './types';

/** XRPL, Xahau, and on-chart calculations. Unknown saved ids fall back to the ledger. */
export const sources: DataSource[] = [dex, calc];

export function getSource(id: string): DataSource {
  return sources.find((s) => s.id === id) ?? dex;
}

export type { Candle, CandleQuery, DataSource, IntervalId, PairDef, PairId, Ticker } from './types';
export { HISTORY_PAGE, INTERVALS, MAX_HISTORY, PAIR_IDS, PAIR_LABELS, isIntervalId } from './types';
export { BUILTIN_INTERVALS, DEFAULT_INTERVAL_FAVORITES, INTERVAL_FAV_KEY, intervalLabel, intervalSeconds, loadIntervalFavorites, parseIntervalId, saveIntervalFavorites, sourceIntervalFor } from './intervals';

export { displayPairName, formatPairLabel, nativeSymbol, loadAllSymbols, cachedCounts } from './catalog';
