// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import '../storage';
import type { DataSource } from './types';
import { PAIR_LABELS } from './types';
import { CALC_PAIRS } from './calc';
import { defaultPairsForNetwork, lookupDexPair } from './dex';
import { DEX_NETWORKS } from './dex-networks';
import { canonicalSector } from './sectors';

type StockListing = 'S&P 500' | 'STOXX 50' | 'GPW' | 'Yahoo';

export const SOURCE_FILTERS = ['all', 'dex'] as const;
export type SourceFilter = (typeof SOURCE_FILTERS)[number];

export type AssetKind = 'crypto' | 'stock' | 'fx' | 'commodity' | 'yield';

export interface SymbolInfo {
  sourceId: string;
  id: string;
  native: string;
  base: string;
  quote: string;
  label: string;
  wsname?: string;
  kind: AssetKind;
  search: string;
  name?: string;
  sector?: string;
  listing?: StockListing;
}

const TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_VER = 3;

/** [id, native, base, quote, wsname, kind, name, sector, listing]. */
type CacheRow = [string, string, string, string, string?, string?, string?, string?, string?];

const KIND_CODE: Record<AssetKind, string> = { crypto: '', stock: 's', fx: 'f', commodity: 'm', yield: 'y' };

function kindFromCode(code: string | undefined): AssetKind {
  if (code === 's') return 'stock';
  if (code === 'f') return 'fx';
  if (code === 'm') return 'commodity';
  if (code === 'y') return 'yield';
  return 'crypto';
}

const LISTING_SET = new Set<StockListing>(['S&P 500', 'STOXX 50', 'GPW', 'Yahoo']);

interface CachePayload {
  v: number;
  t: number;
  rows: CacheRow[];
}

const memory = new Map<string, { t: number; items: SymbolInfo[] }>();
const inflight = new Map<string, Promise<SymbolInfo[]>>();

function cacheKey(sourceId: string): string {
  return `opencharts:symbols:${sourceId}`;
}


function makeInfo(
  sourceId: string,
  id: string,
  native: string,
  base: string,
  quote: string,
  wsname?: string,
  kind: AssetKind = 'crypto',
  name?: string,
  labelOverride?: string,
  sector?: string,
  listing?: StockListing,
): SymbolInfo {
  const label = labelOverride ?? `${base}/${quote}`;
  const cleanSector = canonicalSector(sector);
  const extra = kind === 'stock' ? ' stock xstock equity shares' : '';
  const search = `${id} ${native} ${base}${quote} ${label} ${wsname ?? ''} ${name ?? ''} ${cleanSector ?? ''} ${listing ?? ''}${extra}`.toLowerCase();
  return { sourceId, id, native, base, quote, label, wsname, kind, search, name, sector: cleanSector, listing };
}

function rowToInfo(sourceId: string, row: CacheRow): SymbolInfo {
  const kind = kindFromCode(row[5]);
  const name = row[6] || undefined;
  const sector = row[7] || undefined;
  const listing = row[8] && LISTING_SET.has(row[8] as StockListing) ? (row[8] as StockListing) : undefined;
  const labelOverride = sourceId === 'yahoo' || sourceId === 'treasury' ? row[0] : undefined;
  return makeInfo(sourceId, row[0], row[1], row[2], row[3], row[4], kind, name, labelOverride, sector, listing);
}

function infoToRow(item: SymbolInfo): CacheRow {
  return [item.id, item.native, item.base, item.quote, item.wsname ?? '', KIND_CODE[item.kind], item.name ?? '', item.sector ?? '', item.listing ?? ''];
}

function readCache(sourceId: string): SymbolInfo[] | null {
  const mem = memory.get(sourceId);
  if (mem && Date.now() - mem.t < TTL_MS) return mem.items;
  try {
    const raw = localStorage.getItem(cacheKey(sourceId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachePayload;
    if (parsed.v !== CACHE_VER || !Array.isArray(parsed.rows) || Date.now() - parsed.t >= TTL_MS) return null;
    const items = parsed.rows.map((row) => rowToInfo(sourceId, row));
    memory.set(sourceId, { t: parsed.t, items });
    return items;
  } catch {
    return null;
  }
}

function writeCache(sourceId: string, items: SymbolInfo[]): void {
  const t = Date.now();
  memory.set(sourceId, { t, items });
  try {
    const payload: CachePayload = { v: CACHE_VER, t, rows: items.map(infoToRow) };
    localStorage.setItem(cacheKey(sourceId), JSON.stringify(payload));
  } catch {
    /* quota */
  }
}

function splitKnownQuote(id: string): { base: string; quote: string } | null {
  const upper = id.toUpperCase().replace(/[-_/]/g, '');
  const quotes = ['USDT', 'USDC', 'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'BTC', 'ETH', 'EURT'];
  for (const quote of quotes) {
    if (upper.endsWith(quote) && upper.length > quote.length) {
      return { base: upper.slice(0, -quote.length), quote };
    }
  }
  return null;
}

export function splitPairLabel(pairId: string): string {
  if (pairId.includes('/')) return pairId.replace(/XBT/g, 'BTC');
  if (pairId.includes('-')) return pairId.replace(/-/g, '/').replace(/XBT/g, 'BTC');
  const parts = splitKnownQuote(pairId);
  if (parts) return `${parts.base === 'XBT' ? 'BTC' : parts.base}/${parts.quote}`;
  return pairId;
}

/** Drop a native quote. XPM/XRP and EVR/XAH display as the token; XRP/RLUSD stays. */
export function displayPairName(label: string): string {
  const slash = label.lastIndexOf('/');
  if (slash <= 0) return label;
  const quote = label.slice(slash + 1).trim();
  if (quote === 'XRP' || quote === 'XAH') return label.slice(0, slash).trim();
  return label;
}

export function formatPairLabel(sourceId: string, pairId: string): string {
  if (sourceId === 'calc') {
    const c = CALC_PAIRS.find((p) => p.id === pairId);
    if (c) return displayPairName(c.id.includes('.') ? c.id : c.label);
  }
  const known = PAIR_LABELS[pairId];
  if (known) return displayPairName(known);
  const hit = lookupSymbol(sourceId, pairId);
  if (hit) return displayPairName(hit.label);
  if (sourceId === 'dex') return displayPairName(lookupDexPair(pairId)?.label ?? splitPairLabel(pairId));
  return displayPairName(splitPairLabel(pairId));
}

export function lookupSymbol(sourceId: string, pairId: string): SymbolInfo | undefined {
  const items = memory.get(sourceId)?.items ?? readCache(sourceId) ?? [];
  return items.find((s) => s.id === pairId || s.native === pairId || s.label === pairId);
}

export function fallbackNative(sourceId: string, pairId: string): string {
  if (sourceId === 'binance') {
    if (/USD$/i.test(pairId) && !/USDT$/i.test(pairId) && !/USDC$/i.test(pairId)) return `${pairId}T`.replace(/usdT$/i, 'USDT');
    return pairId.toUpperCase();
  }
  if (sourceId === 'coinbase') {
    if (pairId.includes('-')) return pairId.toUpperCase();
    const parts = splitKnownQuote(pairId);
    return parts ? `${parts.base}-${parts.quote}` : pairId;
  }
  if (sourceId === 'bitstamp') return pairId.toLowerCase().replace(/[-/]/g, '');
  if (sourceId === 'kraken') {
    if (pairId === 'BTCUSD') return 'XBTUSD';
    const compact = pairId.replace(/[-/]/g, '');
    if (isXStockNative(compact)) return compact;
    return compact.toUpperCase();
  }
  if (sourceId === 'yahoo') return pairId;
  if (sourceId === 'dex') return lookupDexPair(pairId)?.native ?? pairId;
  return pairId;
}

export function nativeSymbol(source: DataSource, pairId: string): string {
  const listed = source.pairs.find((p) => p.id === pairId);
  if (listed) return listed.native;
  const hit = lookupSymbol(source.id, pairId);
  if (hit) return hit.native;
  return fallbackNative(source.id, pairId);
}

/** True for Kraken xStock tickers such as AAPLxUSD. */
export function isXStockNative(symbol: string): boolean {
  return /x(USD|EUR|GBP|USDT|USDC)$/.test(symbol.replace(/[-/]/g, ''));
}

export function isKrakenTokenized(pairId: string): boolean {
  const hit = lookupSymbol('kraken', pairId);
  if (hit) return hit.kind === 'stock';
  return isXStockNative(pairId);
}

export function krakenWsName(pairId: string): string | undefined {
  const hit = lookupSymbol('kraken', pairId);
  if (hit?.wsname) return hit.wsname;
  if (hit) return hit.label;
  const label = formatPairLabel('kraken', pairId);
  return label.includes('/') ? label : undefined;
}

function fetchDex(): Promise<SymbolInfo[]> {
  const items: SymbolInfo[] = [];
  const seen = new Set<string>();
  for (const net of DEX_NETWORKS) {
    for (const p of defaultPairsForNetwork(net.id)) {
      const ref = lookupDexPair(p.id);
      if (!ref || ref.networkId !== net.id) continue;
      if (!ref.base || !ref.quote || !ref.label) continue;
      if (ref.base === 'BASE' || ref.quote === 'QUOTE') continue;
      if (seen.has(ref.id)) continue;
      seen.add(ref.id);
      items.push(makeInfo('dex', ref.id, ref.native, ref.base, ref.quote, undefined, 'crypto', ref.networkId, ref.label));
    }
  }
  return Promise.resolve(items);
}

const FETCHERS: Record<string, () => Promise<SymbolInfo[]>> = {
  dex: fetchDex,
};

export function symbolFromYahooQuote(symbol: string, name?: string): SymbolInfo {
  const id = symbol.trim();
  return makeInfo('yahoo', id, id, id, 'USD', undefined, 'stock', name, id);
}

export async function loadSourceSymbols(sourceId: string, force = false): Promise<SymbolInfo[]> {
  if (sourceId === 'dex') force = true;
  if (!force) {
    const cached = readCache(sourceId);
    if (cached?.length) return cached;
  }
  const pending = inflight.get(sourceId);
  if (pending) return pending;
  const fetcher = FETCHERS[sourceId];
  if (!fetcher) return [];
  const task = fetcher()
    .then((items) => {
      items.sort((a, b) => a.label.localeCompare(b.label, 'en'));
      writeCache(sourceId, items);
      return items;
    })
    .finally(() => inflight.delete(sourceId));
  inflight.set(sourceId, task);
  return task;
}

export async function loadAllSymbols(): Promise<{ items: SymbolInfo[]; errors: Record<string, string>; counts: Record<string, number> }> {
  const ids = ['dex'];
  const results = await Promise.allSettled(ids.map((id) => loadSourceSymbols(id)));
  const items: SymbolInfo[] = [];
  const errors: Record<string, string> = {};
  const counts: Record<string, number> = {};
  results.forEach((result, i) => {
    const id = ids[i]!;
    if (result.status === 'fulfilled') {
      items.push(...result.value);
      counts[id] = result.value.length;
    } else {
      const cached = readCache(id);
      if (cached?.length) {
        items.push(...cached);
        counts[id] = cached.length;
      } else counts[id] = 0;
      errors[id] = result.reason instanceof Error ? result.reason.message : String(result.reason);
    }
  });
  return { items, errors, counts };
}

export function cachedCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of Object.keys(FETCHERS)) counts[id] = readCache(id)?.length ?? 0;
  return counts;
}

export type CategoryFilter = 'all' | 'crypto' | 'stocks';

/** Dollar quotes first, then dollar stablecoins, then other fiat, then the rest. */
const STABLE_QUOTES = new Set(['USDT', 'USDC', 'RLUSD']);
const FIAT_QUOTES = new Set(['EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'BRL', 'TRY', 'PLN', 'KRW', 'MXN', 'ZAR', 'SGD', 'HKD', 'NZD', 'INR', 'IDR', 'ARS', 'UAH', 'RUB', 'COP', 'CZK', 'SEK', 'NOK', 'DKK', 'AED']);
const VENUE_RANK: Record<string, number> = { kraken: 0, coinbase: 1, binance: 2, bitstamp: 3, yahoo: 4, dex: 5, calc: 6, treasury: 7 };
const LISTING_RANK: Record<string, number> = { 'S&P 500': 0, 'STOXX 50': 1, GPW: 2, Yahoo: 3 };

function quoteRank(quote: string): number {
  const q = quote.toUpperCase().replace(/^Z(?=[A-Z]{3}$)/, '');
  if (q === 'USD' || q === '') return 0;
  if (STABLE_QUOTES.has(q)) return 1;
  if (FIAT_QUOTES.has(q)) return 2;
  return 3;
}

function matchesSource(item: SymbolInfo, filter: SourceFilter): boolean {
  if (filter === 'all') return true;
  return item.sourceId === 'dex' && Boolean(item.base) && Boolean(item.quote) && Boolean(item.label);
}

export function searchSymbols(
  query: string,
  filter: SourceFilter,
  items: SymbolInfo[],
  limit = 100,
  category: CategoryFilter = 'all',
  sector = 'all',
): SymbolInfo[] {
  const q = query.trim().toLowerCase().replace(/[-_/]/g, '');
  let pool = items.filter((s) => s.id && s.label && s.base && matchesSource(s, filter));
  if (category === 'crypto') pool = pool.filter((s) => s.kind === 'crypto' && s.sourceId !== 'dex');
  if (category === 'stocks') pool = pool.filter((s) => s.kind === 'stock');
  const wanted = canonicalSector(sector);
  if (sector !== 'all') pool = pool.filter((s) => canonicalSector(s.sector) === wanted);
  if (!q) {
    if (category === 'stocks') {
      return [...pool].sort((a, b) => (LISTING_RANK[a.listing ?? ''] ?? 9) - (LISTING_RANK[b.listing ?? ''] ?? 9) || a.label.localeCompare(b.label, 'en')).slice(0, limit);
    }
    return pool.slice(0, limit);
  }
  const ranked: { item: SymbolInfo; rank: number; quote: number; venue: number }[] = [];
  for (const item of pool) {
    const base = item.base.toLowerCase();
    const id = item.id.toLowerCase();
    const compact = `${item.base}${item.quote}`.toLowerCase();
    const label = item.label.toLowerCase().replace('/', '');
    let rank: number | null = null;
    if (base === q || (q === 'btc' && base === 'xbt') || compact === q || label === q) rank = 0;
    else if (base.startsWith(q) || id.startsWith(q) || compact.startsWith(q) || label.startsWith(q)) rank = 1;
    else if (item.search.includes(q) || base.includes(q) || id.includes(q) || label.includes(q)) rank = 2;
    if (rank === null) continue;
    ranked.push({ item, rank, quote: quoteRank(item.quote), venue: VENUE_RANK[item.sourceId] ?? 9 });
  }
  ranked.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.quote !== b.quote) return a.quote - b.quote;
    if (a.venue !== b.venue) return a.venue - b.venue;
    if (a.item.base.length !== b.item.base.length) return a.item.base.length - b.item.base.length;
    return a.item.label.localeCompare(b.item.label, 'en');
  });
  return ranked.slice(0, limit).map((r) => r.item);
}

export function aliasPairId(sourceId: string, pairId: string): string {
  if (sourceId === 'binance' && pairId === 'BTCUSD') return 'BTCUSDT';
  if (sourceId === 'binance' && pairId === 'ETHUSD') return 'ETHUSDT';
  if (sourceId === 'binance' && pairId === 'XRPUSD') return 'XRPUSDT';
  return pairId;
}
