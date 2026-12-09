// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { SUPPORT_CONFIG, supportAddress } from './support';

/** Same classic address as the support page. Empty when that address is not a classic r-address. */
export const FEE_WALLET_ADDRESS = supportAddress(SUPPORT_CONFIG);

/** Market swap fee before whale tiers, in basis points. */
export const MARKET_SWAP_FEE_BPS = 20;

/** Notional is XRP. The first matching tier wins, so larger notionals come first. */
export const WHALE_DISCOUNT = [
  { minNotionalXrp: 100_000, bps: 10 },
  { minNotionalXrp: 10_000, bps: 15 },
] as const;

export const LIMIT_ORDER_FEE_BPS = 0;

/**
 * While true, calcSwapFees still reports the schedule but chargedXrp is 0.
 * The owner turned this off: market swaps pay the schedule from launch.
 */
export const PROMO_FREE_MODE = false;

/** Reference XRPL base transaction fee shown before signing. Xaman may adjust it. */
export const NETWORK_FEE_DROPS = 12;

export type FeeOrderType = 'market' | 'limit';

export interface SwapFeeQuote {
  /** amount * price, in XRP. Callers pass a price denominated in XRP per unit of amount. */
  notionalXrp: number;
  bps: number;
  /** Schedule amount before the promo. */
  swapwickXrp: number;
  /** What would be charged now. Zero while PROMO_FREE_MODE is on. */
  chargedXrp: number;
  promo: boolean;
}

export function calcSwapFees(amount: number, price: number, orderType: FeeOrderType): SwapFeeQuote {
  const notionalXrp = Number.isFinite(amount) && Number.isFinite(price) && amount > 0 && price > 0 ? amount * price : 0;
  let bps = orderType === 'limit' ? LIMIT_ORDER_FEE_BPS : MARKET_SWAP_FEE_BPS;
  if (orderType === 'market') {
    for (const tier of WHALE_DISCOUNT) {
      if (notionalXrp >= tier.minNotionalXrp) {
        bps = tier.bps;
        break;
      }
    }
  }
  const swapwickXrp = (notionalXrp * bps) / 10_000;
  const promo = PROMO_FREE_MODE;
  return {
    notionalXrp,
    bps,
    swapwickXrp,
    chargedXrp: promo ? 0 : swapwickXrp,
    promo,
  };
}
