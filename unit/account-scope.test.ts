// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { accountScope, hydrateXappState, scopedStorageKey, setAccountScope } from '../src/dex/account-scope.ts';

const ADDR = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';

test('outside an xApp account, storage keys stay global', () => {
  setAccountScope(null);
  assert.equal(accountScope(), null);
  assert.equal(scopedStorageKey('opencharts:drawings:dex:pair'), 'opencharts:drawings:dex:pair');
  setAccountScope('not-an-address');
  assert.equal(accountScope(), null);
});

test('drawings and templates are stored under the xApp r-address', () => {
  setAccountScope(ADDR);
  assert.equal(accountScope(), ADDR);
  assert.equal(scopedStorageKey('opencharts:drawings:dex:XRP'), `opencharts:${ADDR}:drawings:dex:XRP`);
  assert.equal(scopedStorageKey('opencharts:templates'), `opencharts:${ADDR}:templates`);
  setAccountScope(null);
});

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      data.set(key, String(value));
    },
    removeItem(key: string) {
      data.delete(key);
    },
    clear() {
      data.clear();
    },
  };
}

test('an empty xApp user store is filled from local drawings before it is read', async () => {
  const store = memoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store });
  const drawing = JSON.stringify([{ id: 'line-1', type: 'hline', price: 1.25 }]);
  store.setItem('opencharts:drawings:dex:XRP', drawing);
  store.setItem('opencharts:layout', '{"interval":"4h"}');
  let saved: unknown = null;
  await hydrateXappState(ADDR, {
    async get() {
      return saved;
    },
    async set(_key, value) {
      saved = value;
      return value;
    },
  });
  const blob = saved as Record<string, string>;
  assert.equal(blob['opencharts:drawings:dex:XRP'], drawing);
  assert.equal(blob['opencharts:layout'], '{"interval":"4h"}');
  assert.equal(store.getItem('opencharts:drawings:dex:XRP'), drawing);
  setAccountScope(null);
});

test('a reload reads drawings from the user store into the local cache', async () => {
  const store = memoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store });
  const drawing = JSON.stringify([{ id: 'kept', type: 'hline', price: 2 }]);
  await hydrateXappState(ADDR, {
    async get() {
      return { 'opencharts:drawings:dex:XRP': drawing, 'opencharts:theme': 'swapwick' };
    },
    async set() {
      throw new Error('store already has data');
    },
  });
  assert.equal(store.getItem(`opencharts:${ADDR}:drawings:dex:XRP`), drawing);
  assert.equal(store.getItem(`opencharts:${ADDR}:theme`), 'swapwick');
  assert.equal(store.getItem('opencharts:theme'), 'swapwick');
  setAccountScope(null);
});
