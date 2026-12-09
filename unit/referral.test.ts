// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { FEE_WALLET_ADDRESS } from '../src/config/fees.ts';
import { captureReferral, loadReferral, referralFromSearch } from '../src/dex/referral.ts';

test('only a classic r-address is read from ?ref=', () => {
  assert.equal(referralFromSearch('?ref=not-an-address'), null);
  assert.equal(referralFromSearch(`?pair=XRP&ref=${FEE_WALLET_ADDRESS}`), FEE_WALLET_ADDRESS);
});

test('a checksum-valid ?ref= is stored and a bad checksum is not', async () => {
  const mem = new Map<string, string>();
  const previous = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => mem.get(key) ?? null,
      setItem: (key: string, value: string) => mem.set(key, value),
    },
  });
  try {
    await captureReferral('?ref=rJJKbp9fXL9AR4kZwVzHLNkUCvY7D1kjCb');
    assert.equal(loadReferral(), null);
    await captureReferral(`?ref=${FEE_WALLET_ADDRESS}`);
    assert.equal(loadReferral(), FEE_WALLET_ADDRESS);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previous });
  }
});
