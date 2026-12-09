// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { amount, buildOffer, toDrops, type LedgerId, type OrderInput, type TxJson } from './tx';

/** Market orders widen the book price by this fraction unless the form says otherwise. */
export const DEFAULT_SLIPPAGE = 0.005;

export type SwapOrderType = 'market' | 'limit';

export interface FeeAsset {
  currency: string;
  issuer?: string;
}

/** How the Swapwick fee will be paid. Null means no fee payment (limit, or nothing owed). */
export interface FeeInstruction {
  kind: 'xrp' | 'iou';
  amount: number;
  currency: string;
  issuer?: string;
  /** Why this asset was chosen. Shown before signing. */
  note: string;
}

export function executionPrice(side: 'buy' | 'sell', expected: number, slippage: number, orderType: SwapOrderType): number {
  if (!(expected > 0)) throw new Error('Expected price must be greater than zero');
  if (orderType === 'limit') return expected;
  const slip = Number.isFinite(slippage) && slippage > 0 ? slippage : 0;
  const worst = side === 'buy' ? expected * (1 + slip) : expected * (1 - slip);
  if (!(worst > 0)) throw new Error('Slippage wipes out the price');
  return worst;
}

function isNative(asset: FeeAsset): boolean {
  return !asset.issuer && (asset.currency === 'XRP' || asset.currency === 'XAH');
}

/**
 * Market fee only. XRP when either leg is XRP. An IOU/IOU swap pays the input
 * asset when the fee wallet already trusts it; otherwise the XRP equivalent.
 * Amounts below one drop are not charged.
 */
export function feeInstruction(input: {
  orderType: SwapOrderType;
  chargedXrp: number;
  pay: FeeAsset;
  receive: FeeAsset;
  feeWalletTrustsPay: boolean;
  /** XRP value of 1 unit of the asset the user pays. Ignored when a leg is XRP. */
  xrpPerPay: number | null;
}): FeeInstruction | null {
  if (input.orderType !== 'market') return null;
  if (!(input.chargedXrp >= 0.000001)) return null;
  if (isNative(input.pay) || isNative(input.receive)) {
    return { kind: 'xrp', amount: input.chargedXrp, currency: 'XRP', note: 'XRP, because this swap uses XRP' };
  }
  if (input.feeWalletTrustsPay && input.xrpPerPay != null && input.xrpPerPay > 0) {
    const amount = input.chargedXrp / input.xrpPerPay;
    if (amount > 0) {
      return {
        kind: 'iou',
        amount,
        currency: input.pay.currency,
        issuer: input.pay.issuer,
        note: `${input.pay.currency}, because the fee wallet has that trust line`,
      };
    }
  }
  return {
    kind: 'xrp',
    amount: input.chargedXrp,
    currency: 'XRP',
    note: 'XRP equivalent, because the fee wallet has no trust line for the input asset',
  };
}

export function buildFeePayment(ledger: LedgerId, account: string, destination: string, fee: FeeInstruction): TxJson {
  if (!destination) throw new Error('Fee wallet address is empty');
  if (!(fee.amount > 0)) throw new Error('Fee amount must be greater than zero');
  const tx: TxJson = {
    TransactionType: 'Payment',
    Account: account,
    Destination: destination,
    Amount: fee.kind === 'xrp' ? toDrops(fee.amount) : amount({ currency: fee.currency, issuer: fee.issuer }, fee.amount, ledger),
  };
  if (ledger === 'xahau') tx.NetworkID = 21337;
  return tx;
}

/** A market fee is collected only after the offer validates as tesSUCCESS. */
export function shouldChargeFee(orderType: SwapOrderType | 'other', engineResult: string | null, fee: FeeInstruction | null): boolean {
  return orderType === 'market' && engineResult === 'tesSUCCESS' && fee != null && fee.amount > 0;
}

export function swapOffer(input: OrderInput): TxJson {
  return buildOffer(input);
}

export function swapPreviewLines(lines: {
  pair: string;
  amount: string;
  expectedPrice: string;
  slippagePct: number;
  networkDrops: number;
  feeText: string;
  total: string;
}): string[] {
  return [
    `Pair: ${lines.pair}`,
    `Amount: ${lines.amount}`,
    `Expected price: ${lines.expectedPrice}`,
    `Slippage: ${lines.slippagePct}%`,
    `Network fee: ${lines.networkDrops} drops`,
    `Swapwick fee: ${lines.feeText}`,
    `Total: ${lines.total}`,
  ];
}

export function xrpscanTxUrl(hash: string): string {
  return `https://xrpscan.com/tx/${hash}`;
}
