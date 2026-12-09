// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { indexedDbTxCache, memoryTxCache, mergeHistory, planHistoryFetch, PNL_CACHE_VERSION, type HistoryCache } from '../src/dex/tx-cache.ts';

interface Row {
  hash: string;
  ledgerIndex: number;
  label: string;
}

test('merge dedupes by hash and tracks ledger bounds', () => {
  const first = mergeHistory<Row>(null, 'rA', [
    { hash: 'b', ledgerIndex: 20, label: 'new' },
    { hash: 'a', ledgerIndex: 10, label: 'old' },
  ], { historyComplete: false, savedAt: 1 });
  assert.deepEqual(first.txs.map((tx) => tx.hash), ['a', 'b']);
  assert.equal(first.ledgerMin, 10);
  assert.equal(first.ledgerMax, 20);
  assert.equal(first.historyComplete, false);
  const second = mergeHistory(first, 'rA', [
    { hash: 'b', ledgerIndex: 20, label: 'replaced' },
    { hash: 'c', ledgerIndex: 5, label: 'older' },
  ], { historyComplete: true, savedAt: 2 });
  assert.deepEqual(second.txs.map((tx) => tx.label), ['older', 'old', 'replaced']);
  assert.equal(second.ledgerMin, 5);
  assert.equal(second.ledgerMax, 20);
  assert.equal(second.historyComplete, true);
  assert.equal(second.version, PNL_CACHE_VERSION);
});

test('fetch plan walks older history once, then only newer ledgers', () => {
  assert.deepEqual(planHistoryFetch(null), {
    newer: null,
    older: { ledgerMin: -1, ledgerMax: -1, forward: false },
  });
  const partial: HistoryCache<Row> = {
    version: 1,
    address: 'rA',
    ledgerMin: 40,
    ledgerMax: 80,
    historyComplete: false,
    txs: [],
    savedAt: 0,
  };
  assert.deepEqual(planHistoryFetch(partial), {
    newer: { ledgerMin: 80, ledgerMax: -1, forward: true },
    older: { ledgerMin: -1, ledgerMax: 40, forward: false },
  });
  assert.deepEqual(planHistoryFetch({ ...partial, historyComplete: true }), {
    newer: { ledgerMin: 80, ledgerMax: -1, forward: true },
    older: null,
  });
  assert.deepEqual(planHistoryFetch({ ...partial, ledgerMin: null, ledgerMax: null, historyComplete: true }), {
    newer: null,
    older: { ledgerMin: -1, ledgerMax: -1, forward: false },
  });
});

test('memory cache round-trips an address', async () => {
  const cache = memoryTxCache<Row>();
  assert.equal(await cache.get('rA'), null);
  const entry = mergeHistory<Row>(null, 'rA', [{ hash: 'a', ledgerIndex: 1, label: 'a' }], { savedAt: 5 });
  await cache.put('rA', entry);
  assert.equal((await cache.get('rA'))?.txs[0]?.label, 'a');
  assert.equal(await cache.get('rB'), null);
});

function fakeIndexedDb() {
  const rows = new Map<string, unknown>();
  let created = false;
  return {
    open() {
      const request: {
        result?: unknown;
        onupgradeneeded?: () => void;
        onsuccess?: () => void;
        onerror?: () => void;
      } = {};
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => created },
          createObjectStore() {
            created = true;
          },
          transaction() {
            const tx: { onerror: ((err: unknown) => void) | null; objectStore: () => unknown } = {
              onerror: null,
              objectStore() {
                return {
                  get(key: string) {
                    const getReq: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
                    queueMicrotask(() => {
                      getReq.result = rows.get(key);
                      getReq.onsuccess?.();
                    });
                    return getReq;
                  },
                  put(value: unknown, key: string) {
                    rows.set(key, value);
                    const putReq: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
                    queueMicrotask(() => {
                      putReq.result = key;
                      putReq.onsuccess?.();
                    });
                    return putReq;
                  },
                };
              },
            };
            return tx;
          },
        };
        request.result = db;
        if (!created) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
}

test('IndexedDB cache stores parsed rows and drops a stale version', async () => {
  const cache = indexedDbTxCache<Row>(fakeIndexedDb() as unknown as IDBFactory);
  const entry = mergeHistory<Row>(null, 'rA', [{ hash: 'h', ledgerIndex: 7, label: 'kept' }], { historyComplete: true, savedAt: 9 });
  await cache.put('rA', entry);
  const loaded = await cache.get('rA');
  assert.equal(loaded?.historyComplete, true);
  assert.equal(loaded?.txs[0]?.label, 'kept');
  await cache.put('rA', { ...entry, version: 999 });
  assert.equal(await cache.get('rA'), null);
});
