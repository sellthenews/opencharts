// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFER_FLAGS } from '../src/dex/tx.ts';
import { DEFAULT_SLIPPAGE, executionPrice, networkFeeLabel, priceImpactPct, swapOffer, swapPreviewLines } from '../src/dex/swap-exec.ts';

const ACC = 'rJJKbp9fXL9AR4kZwVzHLNkUCvY7D1kjCa';
const RLUSD = { currency: 'RLUSD', issuer: 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De' };

test('market offers are immediate-or-cancel at the slippage price; limits are plain', () => {
  assert.equal(DEFAULT_SLIPPAGE, 0.005);
  assert.equal(executionPrice('buy', 2, 0.005, 'market'), 2.01);
  assert.equal(executionPrice('sell', 2, 0.005, 'market'), 1.99);
  assert.equal(executionPrice('buy', 2, 0.5, 'limit'), 2);

  const market = swapOffer({
    ledger: 'xrpl',
    account: ACC,
    side: 'buy',
    base: { currency: 'XRP' },
    quote: RLUSD,
    size: 10,
    price: executionPrice('buy', 0.5, DEFAULT_SLIPPAGE, 'market'),
    type: 'market',
  });
  assert.equal(market.TransactionType, 'OfferCreate');
  assert.equal(market.Flags, OFFER_FLAGS.immediateOrCancel);
  assert.equal(market.TakerPays, '10000000');
  assert.equal((market.TakerGets as { value: string }).value, '5.025');

  const limit = swapOffer({
    ledger: 'xrpl',
    account: ACC,
    side: 'sell',
    base: { currency: 'XRP' },
    quote: RLUSD,
    size: 4,
    price: 0.5,
    type: 'limit',
  });
  assert.equal(limit.Flags, OFFER_FLAGS.sell);
  assert.equal(limit.Flags & OFFER_FLAGS.immediateOrCancel, 0);
});

test('the preview names the trade and the ledger network fee', () => {
  assert.equal(networkFeeLabel(12), '12 drops (0.000012 XRP)');
  assert.ok(Math.abs(priceImpactPct(1, 1.01) - 1) < 1e-9);
  const lines = swapPreviewLines({
    pair: 'XRP/RLUSD',
    amount: '10 XRP',
    rate: '0.5 RLUSD',
    priceImpactPct: 1,
    slippagePct: 0.5,
    networkFee: networkFeeLabel(12),
    total: '10 XRP + 12 drops (0.000012 XRP)',
  });
  assert.deepEqual(lines.at(-2), 'Network fee: 12 drops (0.000012 XRP)');
  assert.equal(lines.at(-1), 'Total: 10 XRP + 12 drops (0.000012 XRP)');
});
