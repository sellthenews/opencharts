// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { AMM_DEPOSIT_FEE_BPS, FEE_WALLET_ADDRESS, LIMIT_ORDER_FEE_BPS, MARKET_SWAP_FEE_BPS, PROMO_FREE_MODE, REFERRAL_SHARE, calcAmmDepositFee, calcSwapFees } from '../src/config/fees.ts';

test('the fee wallet is the configured classic address', () => {
  assert.equal(FEE_WALLET_ADDRESS, 'rEo9s1W4u1R5STTB287JxhxffSxDftVkPJ');
  assert.equal(REFERRAL_SHARE, 0.25);
});

test('market swaps charge 20 bps, and whales step down to 15 and 10', () => {
  assert.equal(PROMO_FREE_MODE, false);
  const retail = calcSwapFees(100, 1, 'market');
  assert.equal(retail.notionalXrp, 100);
  assert.equal(retail.bps, MARKET_SWAP_FEE_BPS);
  assert.equal(retail.swapwickXrp, 0.2);
  assert.equal(retail.chargedXrp, 0.2);
  assert.equal(retail.promo, false);

  const mid = calcSwapFees(10_000, 1, 'market');
  assert.equal(mid.bps, 15);
  assert.equal(mid.swapwickXrp, 15);
  assert.equal(mid.chargedXrp, 15);

  const whale = calcSwapFees(50_000, 2, 'market');
  assert.equal(whale.notionalXrp, 100_000);
  assert.equal(whale.bps, 10);
  assert.equal(whale.swapwickXrp, 100);
  assert.equal(whale.chargedXrp, 100);
});

test('an AMM deposit is a flat 10 bps and ignores whale tiers', () => {
  assert.equal(AMM_DEPOSIT_FEE_BPS, 10);
  assert.equal(calcAmmDepositFee(1000).chargedXrp, 1);
  assert.equal(calcAmmDepositFee(100_000).bps, 10);
  assert.equal(calcAmmDepositFee(100_000).chargedXrp, 100);
  assert.equal(calcAmmDepositFee(0).chargedXrp, 0);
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
