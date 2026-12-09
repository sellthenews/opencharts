// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Hard whitelist. A token is verified only when both the currency code and the
 * issuer match an entry here. Ticker text is never enough.
 *
 * RLUSD is the 160-bit hex of ASCII "RLUSD", listed as currency RLUSD issued by
 * rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De in https://ripple.com/.well-known/xrp-ledger.toml
 * ([[TOKENS]] asset_class rwa, asset_subclass stablecoin, checked 2026-12-09).
 *
 * TODO: other tokenized stocks and RWAs stay out until the issuer's own domain
 * xrp-ledger.toml, or the issuer's official docs, name that exact currency code
 * and issuer. Do not add a ticker from a blog, an explorer, or a search result.
 */

export type RwaKind = 'stablecoin' | 'stock' | 'rwa';

export interface VerifiedRwa {
  /** Exact ledger currency code, including a 40-character hex code. */
  currencyCode: string;
  issuer: string;
  name: string;
  ticker: string;
  kind: RwaKind;
  /** Host that published the xrp-ledger.toml, without a scheme. */
  domain: string;
}

export const RLUSD_CURRENCY = '524C555344000000000000000000000000000000';
export const RLUSD_ISSUER = 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De';

export const VERIFIED_RWA: readonly VerifiedRwa[] = [
  {
    currencyCode: RLUSD_CURRENCY,
    issuer: RLUSD_ISSUER,
    name: 'Ripple USD',
    ticker: 'RLUSD',
    kind: 'stablecoin',
    domain: 'ripple.com',
  },
];
