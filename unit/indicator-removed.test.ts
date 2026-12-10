// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { INDICATOR_PRESETS } from '../src/indicators/types.ts';
import { indicatorStorageKey, loadIndicatorSettings } from '../src/indicators/settings.ts';

test('a first open has no indicators and a saved set is kept', () => {
  installMemoryStorage();
  const pair = 'amm:xrpl:rTest';
  assert.deepEqual(loadIndicatorSettings('dex', pair).items, []);
  localStorage.setItem(
    indicatorStorageKey('dex', pair),
    JSON.stringify({
      v: 2,
      items: [{ id: 'keep', kind: 'ema', visible: true, params: { period: 20 }, style: { color: '#26a69a' } }],
    }),
  );
  assert.deepEqual(loadIndicatorSettings('dex', pair).items.map((item) => item.kind), ['ema']);
  localStorage.setItem(indicatorStorageKey('dex', pair), JSON.stringify({ v: 2, items: [] }));
  assert.deepEqual(loadIndicatorSettings('dex', pair).items, []);
});

test('the removed indicator is not in the catalog', () => {
  assert.equal(INDICATOR_PRESETS.some((preset) => preset.id === 'crypto321-rsi' || /321/i.test(preset.name)), false);
});

function installMemoryStorage(): void {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (key: string) => (mem.has(key) ? mem.get(key)! : null),
    setItem: (key: string, value: string) => {
      mem.set(key, String(value));
    },
    removeItem: (key: string) => {
      mem.delete(key);
    },
    clear: () => mem.clear(),
    key: (index: number) => [...mem.keys()][index] ?? null,
    get length() {
      return mem.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
}

test('a saved layout that names the removed indicator drops it and keeps the rest', () => {
  installMemoryStorage();
  const key = indicatorStorageKey('kraken', 'XRPUSD');
  const previous = localStorage.getItem(key);
  localStorage.setItem(
    key,
    JSON.stringify({
      v: 2,
      items: [
        { id: 'keep', kind: 'rsi', visible: true, params: { period: 14, divergences: 'on' }, style: { color: '#ab47bc' } },
        { id: 'crypto321-rsi', kind: 'crypto321-rsi', visible: true, params: {} },
        { id: 'named', kind: 'rsi', presetId: 'crypto321-rsi', visible: true, params: { period: 14 } },
        { id: 'vol', kind: 'volume', visible: true, params: { period: 50, ma: 'on' } },
        { id: 'defvol', kind: 'volume', visible: true, params: { period: 20, ma: 'on' } },
      ],
    }),
  );
  try {
    const loaded = loadIndicatorSettings('kraken', 'XRPUSD');
    assert.deepEqual(loaded.items.map((item) => item.id), ['keep', 'vol']);
    assert.equal(loaded.items[0]?.kind, 'rsi');
  } finally {
    if (previous == null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  }
});
