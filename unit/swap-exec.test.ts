// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { FEE_WALLET_ADDRESS } from '../src/config/fees.ts';
import { OFFER_FLAGS } from '../src/dex/tx.ts';
import {
  DEFAULT_SLIPPAGE,
  buildFeePayment,
  executionPrice,
  feeInstruction,
  feeSummary,
  referralPayments,
  networkFeeLabel,
  priceImpactPct,
  shouldChargeFee,
  swapOffer,
  swapPreviewLines,
} from '../src/dex/swap-exec.ts';

const ACC = 'rJJKbp9fXL9AR4kZwVzHLNkUCvY7D1kjCa';
const RLUSD = { currency: 'RLUSD', issuer: 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De' };
const SOLO = { currency: 'SOLO', issuer: 'rsoLo2S1kiGeCcn6hCUXVrCpGMWLrRrLZz' };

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

test('a swap that uses XRP pays the fee in XRP', () => {
  const fee = feeInstruction({
    orderType: 'market',
    chargedXrp: 0.2,
    pay: { currency: 'XRP' },
    receive: RLUSD,
    feeWalletTrustsPay: false,
    xrpPerPay: 1,
  });
  assert.equal(fee?.kind, 'xrp');
  assert.equal(fee?.amount, 0.2);
  assert.match(fee?.note ?? '', /uses XRP/);
  const tx = buildFeePayment('xrpl', ACC, FEE_WALLET_ADDRESS, fee!);
  assert.equal(tx.TransactionType, 'Payment');
  assert.equal(tx.Destination, FEE_WALLET_ADDRESS);
  assert.equal(tx.Amount, '200000');
});

test('an IOU swap uses the input asset only when the fee wallet trusts it', () => {
  const trusted = feeInstruction({
    orderType: 'market',
    chargedXrp: 0.2,
    pay: SOLO,
    receive: RLUSD,
    feeWalletTrustsPay: true,
    xrpPerPay: 0.4,
  });
  assert.equal(trusted?.kind, 'iou');
  assert.equal(trusted?.amount, 0.5);
  assert.equal(trusted?.currency, 'SOLO');
  assert.match(trusted?.note ?? '', /trust line/);
  const tx = buildFeePayment('xrpl', ACC, FEE_WALLET_ADDRESS, trusted!);
  assert.equal((tx.Amount as { value: string }).value, '0.5');
  assert.equal((tx.Amount as { issuer: string }).issuer, SOLO.issuer);

  const missing = feeInstruction({
    orderType: 'market',
    chargedXrp: 0.2,
    pay: SOLO,
    receive: RLUSD,
    feeWalletTrustsPay: false,
    xrpPerPay: 0.4,
  });
  assert.equal(missing?.kind, 'xrp');
  assert.equal(missing?.amount, 0.2);
  assert.match(missing?.note ?? '', /no trust line/);
});

test('limit orders and a killed market offer do not charge a fee', () => {
  assert.equal(
    feeInstruction({ orderType: 'limit', chargedXrp: 10, pay: { currency: 'XRP' }, receive: RLUSD, feeWalletTrustsPay: false, xrpPerPay: 1 }),
    null,
  );
  assert.equal(
    feeInstruction({ orderType: 'market', chargedXrp: 0.0000001, pay: { currency: 'XRP' }, receive: RLUSD, feeWalletTrustsPay: false, xrpPerPay: 1 }),
    null,
  );
  const fee = feeInstruction({ orderType: 'market', chargedXrp: 0.2, pay: { currency: 'XRP' }, receive: RLUSD, feeWalletTrustsPay: false, xrpPerPay: 1 });
  assert.equal(shouldChargeFee('market', 'tesSUCCESS', fee), true);
  assert.equal(shouldChargeFee('market', 'tecKILLED', fee), false);
  assert.equal(shouldChargeFee('market', null, fee), false);
  assert.equal(shouldChargeFee('limit', 'tesSUCCESS', fee), false);
  assert.equal(shouldChargeFee('market', 'tesSUCCESS', null), false);
  const amm = feeInstruction({ orderType: 'amm', chargedXrp: 1, pay: { currency: 'XRP' }, receive: RLUSD, feeWalletTrustsPay: false, xrpPerPay: 1 });
  assert.equal(amm?.amount, 1);
  assert.equal(shouldChargeFee('amm', 'tesSUCCESS', amm), true);
  assert.equal(shouldChargeFee('amm', 'tecUNFUNDED', amm), false);
});

test('the pre-sign lines name rate, price impact, both fees, and the total', () => {
  const lines = swapPreviewLines({
    pair: 'XRP/RLUSD',
    amount: '10 XRP',
    rate: '0.5 RLUSD',
    priceImpactPct: 0.12,
    slippagePct: 0.5,
    networkFee: '12 drops (0.000012 XRP)',
    feeLine: '0.20% (0.02 XRP, about 0.01 USD)',
    total: '10 XRP + 0.02 XRP + 12 drops (0.000012 XRP)',
  });
  assert.deepEqual(lines, [
    'Pair: XRP/RLUSD',
    'Amount: 10 XRP',
    'Rate: 0.5 RLUSD',
    'Price impact: 0.12%',
    'Slippage: 0.5%',
    'Network fee: 12 drops (0.000012 XRP)',
    'Swapwick fee: 0.20% (0.02 XRP, about 0.01 USD)',
    'Total: 10 XRP + 0.02 XRP + 12 drops (0.000012 XRP)',
  ]);
  assert.equal(networkFeeLabel(12), '12 drops (0.000012 XRP)');
  assert.equal(priceImpactPct(1, 1.1).toFixed(2), '10.00');
  assert.equal(feeSummary({ bps: 0, amount: 0, currency: 'XRP', usd: 0 }), '0% Free');
  assert.equal(feeSummary({ bps: 20, amount: 0.02, currency: 'XRP', usd: 0.01 }), '0.20% (0.02 XRP, about 0.01 USD)');
  assert.equal(feeSummary({ bps: 20, amount: 0.002, currency: 'XRP', usd: null }), '0.20% (0.002 XRP)');
});

test('a referrer receives 25 percent and the sender never pays themselves', () => {
  const fee = feeInstruction({ orderType: 'market', chargedXrp: 0.2, pay: { currency: 'XRP' }, receive: RLUSD, feeWalletTrustsPay: false, xrpPerPay: 1 })!;
  const split = referralPayments(fee, ACC, 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh');
  assert.equal(split.length, 2);
  assert.equal(split[0]!.destination, FEE_WALLET_ADDRESS);
  assert.equal(split[0]!.fee.amount, 0.15);
  assert.equal(split[1]!.destination, ACC);
  assert.equal(split[1]!.fee.amount, 0.05);
  assert.equal(referralPayments(fee, ACC, ACC).length, 1);
  assert.equal(referralPayments(fee, ACC, ACC)[0]!.fee.amount, 0.2);
  assert.equal(referralPayments(fee, null, ACC).length, 1);
  assert.equal(referralPayments(fee, FEE_WALLET_ADDRESS, 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh').length, 1);
});
