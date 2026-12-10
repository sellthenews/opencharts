// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFER_FLAGS } from '../src/dex/tx.ts';
import { xamanTypeRejected } from '../src/dex/xaman.ts';
import { BATCH_ALL_OR_NOTHING, INNER_BATCH_TXN, batchOuterFeeDrops, batchPayloadErrors, batchSupported, buildBatch, detectXapp, xappTheme } from '../src/dex/xapp.ts';

const closed = { search: '', userAgent: 'Mozilla/5.0', webview: false };

test('xApp mode is the token, the launch query, or the Xaman user agent', () => {
  assert.equal(detectXapp(closed), false);
  assert.equal(detectXapp({ ...closed, search: '?xapp=1' }), true);
  assert.equal(detectXapp({ ...closed, search: '?xAppToken=abc' }), true);
  assert.equal(detectXapp({ ...closed, userAgent: 'Mozilla/5.0 xumm/xapp' }), true);
  assert.equal(detectXapp({ ...closed, userAgent: 'xAppBuilder' }), true);
  assert.equal(detectXapp({ ...closed, webview: true }), true);
});

test('xAppStyle maps onto a readable Swapwick theme', () => {
  assert.equal(xappTheme('LIGHT'), null);
  assert.equal(xappTheme('dark'), null);
  assert.equal(xappTheme('MOONLIGHT'), null);
  assert.equal(xappTheme('ROYAL'), null);
  assert.equal(xappTheme(''), null);
});

test('Xaman error 711 is the missing transaction-type permission', () => {
  assert.equal(xamanTypeRejected(new Error('Error code 711, see XUMM Dev Console, reference: 98db0698-28ba-4b4c-becd-d2df05c95620')), true);
  assert.equal(xamanTypeRejected(new Error('Kod błędu 711, patrz konsola deweloperska XUMM, odniesienie: 98db0698-28ba-4b4c-becd-d2df05c95620')), true);
  assert.equal(xamanTypeRejected(new Error('Xaman did not return an address')), false);
});

test('Xaman on XRPL signs the trade and fee as one Batch', () => {
  assert.equal(batchSupported('xaman', 'xrpl'), true);
  assert.equal(batchSupported('xaman', 'xahau'), false);
  assert.equal(batchSupported(null, 'xrpl'), false);
});

test('a batch is all-or-nothing and inner transactions are unsigned with a zero fee', () => {
  const offer = {
    TransactionType: 'OfferCreate',
    Account: 'rSender',
    Flags: OFFER_FLAGS.immediateOrCancel,
    LastLedgerSequence: 99,
    TakerPays: '1000000',
    TakerGets: { currency: 'USD', issuer: 'rIssuer', value: '1' },
  };
  const fee = {
    TransactionType: 'Payment',
    Account: 'rSender',
    Destination: 'rFee',
    Amount: '200000',
    LastLedgerSequence: 99,
  };
  const batch = buildBatch('rSender', 'xrpl', [offer, fee], 3, 10);
  assert.equal(batch.TransactionType, 'Batch');
  assert.equal(batch.Flags, 0x00010000);
  assert.equal(batch.Flags, BATCH_ALL_OR_NOTHING);
  assert.equal(batch.Sequence, 3);
  assert.equal(batch.Fee, '40');
  assert.equal(batchOuterFeeDrops(10, 2), 40);
  assert.equal(batchOuterFeeDrops(12, 2), 48);
  assert.equal(batch.NetworkID, undefined);
  const raw = batch.RawTransactions as Array<{ RawTransaction: Record<string, unknown> }>;
  assert.equal(raw.length, 2);
  assert.equal(raw[0]!.RawTransaction.TransactionType, 'OfferCreate');
  assert.equal(raw[0]!.RawTransaction.Sequence, 4);
  assert.equal(raw[1]!.RawTransaction.Sequence, 5);
  assert.equal(raw[0]!.RawTransaction.Flags, OFFER_FLAGS.immediateOrCancel | INNER_BATCH_TXN);
  assert.equal(raw[0]!.RawTransaction.Fee, '0');
  assert.equal(raw[0]!.RawTransaction.SigningPubKey, '');
  assert.equal(raw[0]!.RawTransaction.LastLedgerSequence, undefined);
  assert.equal(raw[0]!.RawTransaction.TxnSignature, undefined);
  assert.equal(raw[1]!.RawTransaction.TransactionType, 'Payment');
  assert.equal(raw[1]!.RawTransaction.Fee, '0');
  assert.equal(raw[1]!.RawTransaction.SigningPubKey, '');
  assert.equal(raw[1]!.RawTransaction.Amount, '200000');
  assert.equal((raw[1]!.RawTransaction.Flags as number) & INNER_BATCH_TXN, INNER_BATCH_TXN);
  assert.deepEqual(batchPayloadErrors(batch), []);
  assert.throws(() => buildBatch('rSender', 'xahau', [offer, fee], 3, 10), /XRPL/);
  const broken = { ...batch, Sequence: undefined };
  assert.ok(batchPayloadErrors(broken).some((line) => /Sequence/.test(line)));
  const ticketed = buildBatch('rSender', 'xrpl', [offer, fee], 3, 10, 9);
  assert.equal(ticketed.Sequence, 0);
  assert.equal(ticketed.TicketSequence, 9);
  assert.equal((ticketed.RawTransactions as Array<{ RawTransaction: { Sequence: number } }>)[0]!.RawTransaction.Sequence, 4);
  assert.deepEqual(batchPayloadErrors(ticketed), []);
});
