// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { XRPL_DEFAULT_PAIR } from '../src/sources/ledger-tokens.ts';
import { isKeptMarket, sanitizeLayoutJson, sanitizeRecentJson, sanitizeSyncData, sanitizeWatchJson } from '../src/state-version.ts';

test('only XRPL and Xahau ledger markets are kept', () => {
  assert.equal(isKeptMarket('dex', XRPL_DEFAULT_PAIR.id), true);
  assert.equal(isKeptMarket('dex', 'book:xahau:XAH:EVR.rEvernodee8dJLaFsujS6q1EiXvZYmHXr8'), true);
  assert.equal(isKeptMarket('yahoo', 'AAPL'), false);
  assert.equal(isKeptMarket('kraken', 'AAPLxUSD'), false);
  assert.equal(isKeptMarket('binance', 'BTCUSDT'), false);
  assert.equal(isKeptMarket('dex', 'gt:xrpl:534F4C4F00000000000000000000000000000000.rsoLo2S1kiGeCcn6hCUXVrCpGMWLrRrLZz_XRP'), true);
  assert.equal(isKeptMarket('dex', 'gt:eth:0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640'), false);
  assert.equal(isKeptMarket('dex', 'book:ethereum:ETH:USDC'), false);
});

test('a stock watchlist falls back to XRPL markets', () => {
  const raw = JSON.stringify({
    activeId: 'moje',
    lists: [{ id: 'moje', name: 'Akcje', items: [{ sourceId: 'yahoo', pairId: 'AAPL' }, { sourceId: 'kraken', pairId: 'TSLA' }], sections: [] }],
  });
  const next = JSON.parse(sanitizeWatchJson(raw)) as { lists: { items: { sourceId: string; pairId: string }[] }[] };
  assert.ok(next.lists[0]!.items.length > 0);
  assert.ok(next.lists[0]!.items.every((item) => item.sourceId === 'dex' && item.pairId.includes(':xrpl:')));
});

test('layout, recents, and synced gecko keys are cleared', () => {
  const layout = JSON.parse(sanitizeLayoutJson(JSON.stringify({ sourceId: 'yahoo', pairId: 'AAPL', intervalId: '1D', theme: 'dark' }))) as { sourceId: string; pairId: string };
  assert.equal(layout.sourceId, 'dex');
  assert.equal(layout.pairId, XRPL_DEFAULT_PAIR.id);
  assert.deepEqual(JSON.parse(sanitizeRecentJson(JSON.stringify([{ sourceId: 'yahoo', id: 'MSFT' }, { sourceId: 'dex', id: XRPL_DEFAULT_PAIR.id }]))), [
    { sourceId: 'dex', id: XRPL_DEFAULT_PAIR.id },
  ]);
  const synced = sanitizeSyncData({
    'opencharts:symbols:yahoo': '{}',
    'opencharts:candles:kraken:AAPL:1D': '[]',
    'opencharts:dex-network': 'ethereum',
    'opencharts:theme': 'glass',
  });
  assert.equal('opencharts:symbols:yahoo' in synced, false);
  assert.equal('opencharts:candles:kraken:AAPL:1D' in synced, false);
  assert.equal(synced['opencharts:dex-network'], 'xrpl');
  assert.equal(synced['opencharts:theme'], 'swapwick');
});
