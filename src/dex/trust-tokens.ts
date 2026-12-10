// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { XAHAU_DEFAULT_PAIR, XRPL_DEFAULT_PAIR, decodeXrplCurrency, type DexPairRef } from '../sources/ledger-tokens';

export interface TrustLineRef {
  currency: string;
  issuer?: string;
}

/** Currency and issuer, so two tokens that share a ticker stay distinct. */
export function trustLineKey(code: string, issuer: string): string {
  return `${code.toUpperCase()}|${issuer}`;
}

/**
 * Tokens tab while a Xaman wallet is connected: native XRP (or XAH) first,
 * then each trust-line token. Catalog rows are reused. A line the catalog
 * does not list still gets one row.
 */
export function walletTokenPairs(catalog: DexPairRef[], lines: TrustLineRef[], native: 'XRP' | 'XAH'): DexPairRef[] {
  const wanted = new Map<string, { code: string; issuer: string }>();
  for (const line of lines) {
    if (!line.issuer) continue;
    const code = decodeXrplCurrency(line.currency);
    if (!code || code.toUpperCase() === native) continue;
    const key = trustLineKey(code, line.issuer);
    if (!wanted.has(key)) wanted.set(key, { code, issuer: line.issuer });
  }
  const matched: DexPairRef[] = [];
  const seen = new Set<string>();
  for (const pair of catalog) {
    if (!pair.baseIssuer || pair.base.toUpperCase() === native) continue;
    const key = trustLineKey(pair.base, pair.baseIssuer);
    if (!wanted.has(key) || seen.has(key)) continue;
    seen.add(key);
    matched.push(pair);
  }
  const extra: DexPairRef[] = [];
  for (const [key, line] of wanted) {
    if (seen.has(key)) continue;
    const networkId = native === 'XAH' ? 'xahau' : 'xrpl';
    extra.push({
      id: `book:${networkId}:${line.code}.${line.issuer}_${native}`,
      networkId,
      kind: 'book',
      label: `${line.code}/${native}`,
      base: line.code,
      quote: native,
      native: `${line.code}.${line.issuer}_${native}`,
      baseIssuer: line.issuer,
    });
  }
  const head = native === 'XRP' ? { ...XRPL_DEFAULT_PAIR, label: 'XRP' } : { ...XAHAU_DEFAULT_PAIR, label: 'XAH' };
  return [head, ...matched, ...extra];
}
