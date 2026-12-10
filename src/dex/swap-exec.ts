// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { FEE_WALLET_ADDRESS, REFERRAL_SHARE } from '../config/fees';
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
  orderType: SwapOrderType | 'amm';
  chargedXrp: number;
  pay: FeeAsset;
  receive: FeeAsset;
  feeWalletTrustsPay: boolean;
  /** XRP value of 1 unit of the asset the user pays. Ignored when a leg is XRP. */
  xrpPerPay: number | null;
}): FeeInstruction | null {
  if (input.orderType === 'limit') return null;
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

export interface FeeDestination {
  destination: string;
  fee: FeeInstruction;
}

/**
 * The Swapwick fee stays the same size. A stored referrer who is not the sender
 * receives REFERRAL_SHARE as a second Payment; the fee wallet receives the rest.
 * A slice below one drop is not split.
 */
export function referralPayments(fee: FeeInstruction, referrer: string | null, sender: string): FeeDestination[] {
  const house: FeeDestination = { destination: FEE_WALLET_ADDRESS, fee };
  if (!referrer || referrer === sender || referrer === FEE_WALLET_ADDRESS) return [house];
  const slice = Math.round(fee.amount * REFERRAL_SHARE * 1_000_000) / 1_000_000;
  const rest = Math.round((fee.amount - slice) * 1_000_000) / 1_000_000;
  if (!(slice >= 0.000001) || !(rest >= 0.000001)) return [house];
  return [
    { destination: FEE_WALLET_ADDRESS, fee: { ...fee, amount: rest } },
    { destination: referrer, fee: { ...fee, amount: slice, note: 'Referral share of the Swapwick fee' } },
  ];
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
export function shouldChargeFee(orderType: SwapOrderType | 'amm' | 'other', engineResult: string | null, fee: FeeInstruction | null): boolean {
  return (orderType === 'market' || orderType === 'amm') && engineResult === 'tesSUCCESS' && fee != null && fee.amount > 0;
}

export function swapOffer(input: OrderInput): TxJson {
  return buildOffer(input);
}

/** Book-walk impact versus the touch price, in percent. */
export function priceImpactPct(mid: number, average: number): number {
  if (!(mid > 0) || !(average > 0)) return 0;
  return (Math.abs(average - mid) / mid) * 100;
}

function trimAmount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return n.toFixed(6).replace(/\.?0+$/, '') || '0';
}

/** 12 drops is 0.000012 XRP. Both are written out so neither the count nor the XRP amount is a placeholder. */
export function networkFeeLabel(drops: number): string {
  const xrp = (drops / 1_000_000).toFixed(6);
  return `${drops} drops (${xrp} XRP)`;
}

/** Limit orders are 0% Free. Market fees read as percent, then the amount in parentheses. */
export function feeSummary(input: { bps: number; amount: number; currency: string; usd: number | null }): string {
  if (!(input.bps > 0) || !(input.amount > 0)) return '0% Free';
  const pct = (input.bps / 100).toFixed(2);
  const usd = input.usd != null && Number.isFinite(input.usd) && input.usd > 0 ? `, about ${input.usd.toFixed(2)} USD` : '';
  return `${pct}% (${trimAmount(input.amount)} ${input.currency}${usd})`;
}

export function swapPreviewLines(lines: {
  pair: string;
  amount: string;
  rate: string;
  priceImpactPct: number;
  slippagePct: number;
  networkFee: string;
  feeLine: string;
  total: string;
}): string[] {
  const fee = lines.feeLine === '0% Free' ? 'Swapwick fee: 0% Free' : `Swapwick fee: ${lines.feeLine}`;
  return [
    `Pair: ${lines.pair}`,
    `Amount: ${lines.amount}`,
    `Rate: ${lines.rate}`,
    `Price impact: ${lines.priceImpactPct.toFixed(2)}%`,
    `Slippage: ${lines.slippagePct}%`,
    `Network fee: ${lines.networkFee}`,
    fee,
    `Total: ${lines.total}`,
  ];
}

export function xrpscanTxUrl(hash: string): string {
  return `https://xrpscan.com/tx/${hash}`;
}
