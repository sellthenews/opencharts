// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { walletTokenPairs } from '../src/dex/trust-tokens.ts';
import type { DexPairRef } from '../src/sources/ledger-tokens.ts';

function pair(base: string, issuer: string): DexPairRef {
  return {
    id: `gt:xrpl:${base}.${issuer}_XRP`,
    networkId: 'xrpl',
    kind: 'gt',
    label: `${base}/XRP`,
    base,
    quote: 'XRP',
    native: `${base}.${issuer}_XRP`,
    baseIssuer: issuer,
  };
}

test('a connected wallet keeps XRP and its trust-line tokens', () => {
  const catalog = [pair('SOLO', 'rSolo'), pair('PHNIX', 'rPhnix'), pair('FUZZY', 'rFuzzy')];
  const rows = walletTokenPairs(catalog, [{ currency: 'PHNIX', issuer: 'rPhnix' }, { currency: 'CORE', issuer: 'rCore' }], 'XRP');
  assert.deepEqual(rows.map((row) => row.base), ['XRP', 'PHNIX', 'CORE']);
  assert.equal(rows[0]?.label, 'XRP');
  assert.equal(rows[2]?.baseIssuer, 'rCore');
});

test('the same ticker from another issuer is not the held token', () => {
  const catalog = [pair('PHNIX', 'rOther')];
  const rows = walletTokenPairs(catalog, [{ currency: 'PHNIX', issuer: 'rPhnix' }], 'XRP');
  assert.deepEqual(rows.map((row) => row.base), ['XRP', 'PHNIX']);
  assert.equal(rows[1]?.baseIssuer, 'rPhnix');
});
