// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchSymbols, type SymbolInfo } from '../src/sources/catalog.ts';
import { canonicalSector, SECTORS } from '../src/sources/sectors.ts';
import { candlesFromHistory, mergeDailyCandle, stockBaseInterval, utcDay } from '../src/sources/stock-bars.ts';
import { rowsFromIndex } from '../src/sources/stock-index.ts';
import type { Candle } from '../src/sources/types.ts';

function sym(partial: Partial<SymbolInfo> & Pick<SymbolInfo, 'sourceId' | 'id' | 'base'>): SymbolInfo {
  const quote = partial.quote ?? 'USD';
  const label = partial.label ?? partial.base;
  return {
    sourceId: partial.sourceId,
    id: partial.id,
    native: partial.native ?? partial.id,
    base: partial.base,
    quote,
    label,
    kind: partial.kind ?? 'crypto',
    search: partial.search ?? `${label} ${partial.base}`.toLowerCase(),
    name: partial.name,
    sector: partial.sector,
    listing: partial.listing,
  };
}

test('sector aliases collapse onto one list', () => {
  assert.equal(canonicalSector('Tech'), 'Technology');
  assert.equal(canonicalSector('Information Technology'), 'Technology');
  assert.equal(canonicalSector('Financial Services'), 'Financials');
  assert.equal(canonicalSector('Health Care'), 'Healthcare');
  assert.equal(canonicalSector('Consumer Discretionary'), 'Consumer Cyclical');
  assert.equal(canonicalSector('Consumer Staples'), 'Consumer Defensive');
  assert.equal(canonicalSector('Materials'), 'Basic Materials');
  assert.equal(canonicalSector('Telecommunications'), 'Communication Services');
  assert.equal(canonicalSector('not a sector'), undefined);
  assert.equal(SECTORS.length, 11);
  assert.equal(new Set(SECTORS).size, 11);
});

test('stocks search drops crypto, FX and DEX, and keeps sector badges data', () => {
  const items = [
    sym({ sourceId: 'kraken', id: 'XBTUSD', base: 'BTC', quote: 'USD', label: 'BTC/USD' }),
    sym({ sourceId: 'kraken', id: 'AAPLxUSD', base: 'AAPLx', quote: 'USD', label: 'AAPLx/USD', kind: 'stock' }),
    sym({ sourceId: 'yahoo', id: 'AAPL', base: 'AAPL', quote: 'USD', label: 'AAPL', kind: 'stock', sector: 'Technology', listing: 'S&P 500', name: 'Apple' }),
    sym({ sourceId: 'yahoo', id: 'CDR', base: 'CDR', quote: 'PLN', label: 'CDR', kind: 'stock', sector: 'Communication Services', listing: 'GPW', name: 'CD Projekt' }),
    sym({ sourceId: 'yahoo', id: 'CHFPLN=X', base: 'CHFPLN=X', label: 'CHF/PLN', kind: 'fx' }),
    sym({ sourceId: 'dex', id: 'amm:xrpl:abc', base: 'XRP', quote: 'RLUSD', label: 'XRP/RLUSD', name: 'xrpl' }),
    sym({ sourceId: 'treasury', id: 'US10Y', base: 'US10Y', label: 'US 10Y yield', kind: 'yield' }),
  ];
  const stocks = searchSymbols('', 'all', items, 20, 'stocks').map((s) => s.id);
  assert.deepEqual(stocks, ['AAPL', 'CDR', 'AAPLxUSD']);
  const tech = searchSymbols('', 'all', items, 20, 'stocks', 'Technology').map((s) => s.id);
  assert.deepEqual(tech, ['AAPL']);
  const gpw = searchSymbols('cd', 'gpw', items, 20, 'stocks').map((s) => s.id);
  assert.deepEqual(gpw, ['CDR']);
  const crypto = searchSymbols('', 'all', items, 20, 'crypto').map((s) => s.id);
  assert.deepEqual(crypto, ['XBTUSD']);
});

test('daily history merges the live session bar and aggregates from the base interval', () => {
  const history = candlesFromHistory({
    t: [utcDay(1_700_000_000), utcDay(1_700_086_400)],
    o: [10, 11],
    h: [12, 13],
    l: [9, 10],
    c: [11, 12],
    v: [100, 110],
  });
  assert.equal(history.length, 2);
  const live: Candle = { time: history[1]!.time + 3600, open: 12, high: 14, low: 11, close: 13, volume: 50 };
  const merged = mergeDailyCandle(history, live);
  assert.equal(merged.length, 2);
  assert.equal(merged[1]!.close, 13);
  assert.equal(merged[1]!.time, utcDay(live.time));
  assert.equal(stockBaseInterval('45m'), '15m');
  assert.equal(stockBaseInterval('3m'), '1m');
  assert.equal(stockBaseInterval('4h'), '1h');
  assert.equal(stockBaseInterval('1W'), '1D');
});

test('stock index drops duplicate and crypto rows', () => {
  const rows = rowsFromIndex({
    symbols: [
      { symbol: 'AAPL', name: 'Apple', region: 'USA', sector: 'Information Technology', currency: 'USD', source: 'S&P 500' },
      { symbol: 'aapl', name: 'Dup', region: 'USA', sector: 'Technology', currency: 'USD', source: 'S&P 500' },
      { symbol: 'BTC-USD', name: 'Bitcoin', region: 'USA', sector: 'Technology', currency: 'USD', source: 'S&P 500' },
      { symbol: 'CDR', name: 'CD Projekt', region: 'PL', sector: 'Communication Services', currency: 'PLN', source: 'GPW' },
    ],
  });
  assert.deepEqual(rows.map((r) => r.symbol), ['AAPL', 'CDR']);
  assert.equal(rows[0]!.sector, 'Technology');
  assert.equal(rows[1]!.region, 'PL');
});
