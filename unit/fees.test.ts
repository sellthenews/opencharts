// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { SUPPORT_CONFIG, supportAddress } from '../src/config/support.ts';
import { FEE_WALLET_ADDRESS, LIMIT_ORDER_FEE_BPS, MARKET_SWAP_FEE_BPS, PROMO_FREE_MODE, calcSwapFees } from '../src/config/fees.ts';

test('the fee wallet is the support XRP address', () => {
  assert.equal(FEE_WALLET_ADDRESS, supportAddress(SUPPORT_CONFIG));
  assert.equal(FEE_WALLET_ADDRESS, 'rEo9s1W4u1R5STTB287JxhxffSxDftVkPJ');
});

test('market swaps use 20 bps, whales step down, and the promo charges nothing', () => {
  assert.equal(PROMO_FREE_MODE, true);
  const retail = calcSwapFees(100, 1, 'market');
  assert.equal(retail.notionalXrp, 100);
  assert.equal(retail.bps, MARKET_SWAP_FEE_BPS);
  assert.equal(retail.swapwickXrp, 0.2);
  assert.equal(retail.chargedXrp, 0);
  assert.equal(retail.promo, true);

  const mid = calcSwapFees(10_000, 1, 'market');
  assert.equal(mid.bps, 15);
  assert.equal(mid.swapwickXrp, 15);
  assert.equal(mid.chargedXrp, 0);

  const whale = calcSwapFees(50_000, 2, 'market');
  assert.equal(whale.notionalXrp, 100_000);
  assert.equal(whale.bps, 10);
  assert.equal(whale.swapwickXrp, 100);
  assert.equal(whale.chargedXrp, 0);
});

test('limit orders are free on the schedule', () => {
  const limit = calcSwapFees(100_000, 1, 'limit');
  assert.equal(limit.bps, LIMIT_ORDER_FEE_BPS);
  assert.equal(limit.swapwickXrp, 0);
  assert.equal(limit.chargedXrp, 0);
});

test('a non-positive amount or price has no notional', () => {
  assert.equal(calcSwapFees(0, 1, 'market').notionalXrp, 0);
  assert.equal(calcSwapFees(-5, 2, 'market').bps, MARKET_SWAP_FEE_BPS);
  assert.equal(calcSwapFees(1, Number.NaN, 'market').swapwickXrp, 0);
});
