// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { canonicalSector, type Sector } from './sectors';

export type StockRegion = 'USA' | 'EU' | 'PL';
export type StockListing = 'S&P 500' | 'STOXX 50' | 'GPW' | 'Yahoo';

export interface StockIndexEntry {
  symbol: string;
  name: string;
  region: StockRegion;
  sector: Sector | '';
  currency: string;
  source: StockListing;
}

const LISTINGS = new Set<StockListing>(['S&P 500', 'STOXX 50', 'GPW', 'Yahoo']);

/** Spot pairs that must never land in the stock index. */
const CRYPTO_SYMBOL = /^(BTC|ETH|XRP|SOL|DOGE|ADA|LTC|XLM|USDT|USDC|RLUSD)([-./]|$)/i;

function dataUrl(file: string): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : './';
  return `${base}data/${file}`;
}

function asRegion(value: unknown): StockRegion {
  return value === 'EU' || value === 'PL' ? value : 'USA';
}

function asListing(value: unknown): StockListing | null {
  return typeof value === 'string' && LISTINGS.has(value as StockListing) ? (value as StockListing) : null;
}

export function rowsFromIndex(body: unknown): StockIndexEntry[] {
  const raw = Array.isArray(body) ? body : (body as { symbols?: unknown } | null)?.symbols;
  if (!Array.isArray(raw)) return [];
  const out: StockIndexEntry[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const symbol = String(rec.symbol ?? '').trim();
    if (!symbol || CRYPTO_SYMBOL.test(symbol) || seen.has(symbol.toUpperCase())) continue;
    const source = asListing(rec.source);
    if (!source || source === 'Yahoo') continue;
    seen.add(symbol.toUpperCase());
    out.push({
      symbol,
      name: String(rec.name ?? symbol).trim() || symbol,
      region: asRegion(rec.region),
      sector: canonicalSector(typeof rec.sector === 'string' ? rec.sector : '') ?? '',
      currency: String(rec.currency ?? 'USD').trim() || 'USD',
      source,
    });
  }
  return out;
}

let indexTask: Promise<Map<string, StockIndexEntry>> | null = null;

export function loadStockMap(): Promise<Map<string, StockIndexEntry>> {
  if (!indexTask) {
    indexTask = (async () => {
      try {
        const res = await fetch(dataUrl('stocks-index.json'));
        if (!res.ok) return new Map();
        const rows = rowsFromIndex(await res.json());
        return new Map(rows.map((row) => [row.symbol.toUpperCase(), row]));
      } catch {
        return new Map();
      }
    })();
  }
  return indexTask;
}

export function resetStockMapForTests(): void {
  indexTask = null;
}
