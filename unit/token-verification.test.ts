// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { RLUSD_CURRENCY, RLUSD_ISSUER } from '../src/config/verifiedRWA.ts';
import { verifyToken } from '../src/dex/token-verification.ts';

test('verified requires the exact RLUSD currency code and issuer', () => {
  assert.equal(verifyToken({ currencyCode: RLUSD_CURRENCY, issuer: RLUSD_ISSUER }), 'verified');
  assert.equal(verifyToken({ currencyCode: 'RLUSD', issuer: RLUSD_ISSUER }), 'verified');
});

test('a different issuer using the RLUSD ticker or name is impersonation', () => {
  assert.equal(verifyToken({ currencyCode: RLUSD_CURRENCY, issuer: 'rFakeIssuer111111111111111111' }), 'impersonation');
  assert.equal(verifyToken({ currencyCode: 'RLUSD', issuer: 'rFakeIssuer111111111111111111' }), 'impersonation');
  assert.equal(verifyToken({ currencyCode: 'FOO', issuer: 'rOther', name: 'Ripple USD' }), 'impersonation');
  assert.equal(verifyToken({ currencyCode: 'RLUSD' }), 'impersonation');
});

test('a well-known stock ticker from any issuer is impersonation', () => {
  assert.equal(verifyToken({ currencyCode: 'AAPL', issuer: 'rStockLookalike11111111111111' }), 'impersonation');
});

test('an unknown token is unverified', () => {
  assert.equal(verifyToken({ currencyCode: 'SOLO', issuer: 'rsoLo2S1kiGeCcn6hCUXVrCpGMWLrRrLZz' }), 'unverified');
  assert.equal(verifyToken({ currencyCode: 'XRP' }), 'unverified');
  assert.equal(verifyToken({ currencyCode: '' }), 'unverified');
});
