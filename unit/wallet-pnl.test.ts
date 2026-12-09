// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { SUPPORT_CONFIG } from '../src/config/support.ts';
import {
  collectAccountTx,
  computeWalletPnl,
  fillsFromTransactions,
  isClassicAddress,
  pairTrades,
  WALLET_TX_CAP,
  type TradeFill,
} from '../src/dex/wallet-pnl.ts';

const ACCOUNT = 'rTrader';
const ISSUER = 'rIssuer';
const RIPPLE_DATE = 800_000_000;

function offer(opts: { hash: string; xrpPrev: string; xrpFinal: string; iouPrev: string; iouFinal: string; result?: string }): unknown {
  return {
    hash: opts.hash,
    tx_json: {
      TransactionType: 'OfferCreate',
      Account: ACCOUNT,
      Fee: '12',
      date: RIPPLE_DATE,
    },
    meta: {
      TransactionResult: opts.result ?? 'tesSUCCESS',
      AffectedNodes: [
        {
          ModifiedNode: {
            LedgerEntryType: 'AccountRoot',
            FinalFields: { Account: ACCOUNT, Balance: opts.xrpFinal },
            PreviousFields: { Balance: opts.xrpPrev },
          },
        },
        {
          ModifiedNode: {
            LedgerEntryType: 'RippleState',
            FinalFields: {
              Balance: { currency: 'USD', issuer: ACCOUNT, value: opts.iouFinal },
              HighLimit: { currency: 'USD', issuer: ISSUER, value: '0' },
              LowLimit: { currency: 'USD', issuer: ACCOUNT, value: '1000' },
            },
            PreviousFields: { Balance: { currency: 'USD', issuer: ACCOUNT, value: opts.iouPrev } },
          },
        },
      ],
    },
  };
}

test('classic addresses need a valid checksum', async () => {
  assert.equal(await isClassicAddress(SUPPORT_CONFIG.xrpAddress), true);
  assert.equal(await isClassicAddress('rEo9s1W4u1R5STTB287JxhxffSxDftVkPK'), false);
  assert.equal(await isClassicAddress('not-an-address'), false);
});

test('OfferCreate meta becomes a token buy, and a plain payment is ignored', () => {
  const buy = offer({ hash: 'B', xrpPrev: '105000012', xrpFinal: '100000000', iouPrev: '0', iouFinal: '10' });
  const payment = {
    hash: 'P',
    tx_json: { TransactionType: 'Payment', Account: ACCOUNT, Fee: '12', date: RIPPLE_DATE, Destination: 'rOther' },
    meta: {
      TransactionResult: 'tesSUCCESS',
      AffectedNodes: [
        {
          ModifiedNode: {
            LedgerEntryType: 'AccountRoot',
            FinalFields: { Account: ACCOUNT, Balance: '99000000' },
            PreviousFields: { Balance: '100000012' },
          },
        },
      ],
    },
  };
  const failed = offer({ hash: 'F', xrpPrev: '105000012', xrpFinal: '100000000', iouPrev: '0', iouFinal: '10', result: 'tecUNFUNDED_OFFER' });
  const fills = fillsFromTransactions([failed, payment, buy], ACCOUNT);
  assert.equal(fills.length, 1);
  assert.equal(fills[0]!.side, 'buy');
  assert.equal(fills[0]!.asset.currency, 'USD');
  assert.equal(fills[0]!.asset.issuer, ISSUER);
  assert.equal(fills[0]!.qty, 10);
  assert.equal(fills[0]!.counter.currency, 'XRP');
  assert.ok(Math.abs(fills[0]!.counterQty - 5) < 1e-9);
});

test('weighted average cost, realized PnL, and win rate', () => {
  const fills: TradeFill[] = [
    { time: 1, hash: 'a', asset: { currency: 'USD', issuer: ISSUER }, side: 'buy', qty: 10, counter: { currency: 'XRP', issuer: '' }, counterQty: 20 },
    { time: 2, hash: 'b', asset: { currency: 'USD', issuer: ISSUER }, side: 'buy', qty: 10, counter: { currency: 'XRP', issuer: '' }, counterQty: 40 },
    { time: 3, hash: 'c', asset: { currency: 'USD', issuer: ISSUER }, side: 'sell', qty: 10, counter: { currency: 'XRP', issuer: '' }, counterQty: 50 },
  ];
  const pnl = computeWalletPnl(fills, { xrpPerToken: { [`USD.${ISSUER}`]: 3 }, rlusdPerXrp: 2 }, { xrpBalance: 100, holdings: [{ currency: 'USD', issuer: ISSUER, qty: 10 }] });
  const row = pnl.assets[0]!;
  assert.equal(row.avgEntryXrp, 3);
  assert.equal(row.avgEntryRlusd, 6);
  assert.equal(row.qty, 10);
  assert.equal(row.realizedXrp, 20);
  assert.equal(row.unrealizedXrp, 0);
  assert.equal(pnl.realizedXrp, 20);
  assert.equal(pnl.winRate, 1);
  assert.equal(pnl.totalValueXrp, 130);
  assert.equal(pnl.best.length, 1);
  assert.equal(pnl.best[0]!.pnlXrp, 20);
  assert.equal(pnl.worst.length, 0);
});

test('a losing sell is a worst move', () => {
  const fills: TradeFill[] = [
    { time: 1, hash: 'a', asset: { currency: 'USD', issuer: ISSUER }, side: 'buy', qty: 10, counter: { currency: 'XRP', issuer: '' }, counterQty: 50 },
    { time: 2, hash: 'b', asset: { currency: 'USD', issuer: ISSUER }, side: 'sell', qty: 10, counter: { currency: 'XRP', issuer: '' }, counterQty: 20 },
  ];
  const pnl = computeWalletPnl(fills, { xrpPerToken: {}, rlusdPerXrp: 0 });
  assert.equal(pnl.realizedXrp, -30);
  assert.equal(pnl.winRate, 0);
  assert.equal(pnl.worst[0]!.pnlXrp, -30);
  assert.equal(pnl.assets[0]!.qty, 0);
});

test('pair trades mark buys of the base and keep its average entry in the quote', () => {
  const fills: TradeFill[] = [
    { time: 10, hash: 'a', asset: { currency: 'XRP', issuer: '' }, side: 'buy', qty: 2, counter: { currency: 'RLUSD', issuer: ISSUER }, counterQty: 1 },
    { time: 20, hash: 'b', asset: { currency: 'RLUSD', issuer: ISSUER }, side: 'buy', qty: 1, counter: { currency: 'XRP', issuer: '' }, counterQty: 1 },
  ];
  const base = { currency: 'XRP', issuer: '' };
  const quote = { currency: 'RLUSD', issuer: ISSUER };
  const pair = pairTrades(fills, base, quote);
  assert.deepEqual(pair.marks.map((m) => m.side), ['buy', 'sell']);
  assert.equal(pair.marks[0]!.price, 0.5);
  assert.equal(pair.marks[1]!.price, 1);
  assert.equal(pair.avgEntry, 0.5);
});

test('account_tx pagination stops at the cap', async () => {
  let calls = 0;
  const { txs, capped } = await collectAccountTx(async (marker) => {
    calls += 1;
    assert.equal(marker, calls === 1 ? undefined : calls - 1);
    return { transactions: [calls], marker: calls < 5 ? calls : undefined };
  }, 3);
  assert.deepEqual(txs, [1, 2, 3]);
  assert.equal(capped, true);
  assert.ok(WALLET_TX_CAP >= 2000);
});
