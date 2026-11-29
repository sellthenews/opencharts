// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import '../storage';
import { fetchJson } from './http';
import type { DataSource } from './types';
import { PAIR_LABELS } from './types';
import { TREASURY_PAIRS } from './treasury';
import { YAHOO_STOCKS } from './yahoo';
import { CALC_PAIRS } from './calc';
import { defaultPairsForNetwork, lookupDexPair } from './dex';
import { loadDexNetworkId } from './dex-networks';

export const SOURCE_FILTERS = ['all', 'kraken', 'binance', 'coinbase', 'bitstamp', 'yahoo', 'dex', 'calc'] as const;
export type SourceFilter = (typeof SOURCE_FILTERS)[number];

export type AssetKind = 'crypto' | 'stock';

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
}

const TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_VER = 2;

/** [id, native, base, quote, wsname, kind] — kind is 's' for stock, omitted/empty for crypto. */
type CacheRow = [string, string, string, string, string?, string?, string?];

interface CachePayload {
  v: number;
  t: number;
  rows: CacheRow[];
}

const memory = new Map<string, { t: number; items: SymbolInfo[] }>();
const inflight = new Map<string, Promise<SymbolInfo[]>>();

const KRAKEN_ASSET: Record<string, string> = {
  XXBT: 'BTC',
  XBT: 'BTC',
  XETH: 'ETH',
  XLTC: 'LTC',
  XXRP: 'XRP',
  XXLM: 'XLM',
  XZEC: 'ZEC',
  ZUSD: 'USD',
  ZEUR: 'EUR',
  ZGBP: 'GBP',
  ZJPY: 'JPY',
  ZCAD: 'CAD',
  ZAUD: 'AUD',
  ZCHF: 'CHF',
};

function cacheKey(sourceId: string): string {
  return `opencharts:symbols:${sourceId}`;
}

function krakenAsset(code: string): string {
  if (KRAKEN_ASSET[code]) return KRAKEN_ASSET[code];
  if ((code.startsWith('X') || code.startsWith('Z')) && code.length === 4) {
    const rest = code.slice(1);
    return KRAKEN_ASSET[rest] ?? rest;
  }
  return code === 'XBT' ? 'BTC' : code;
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
): SymbolInfo {
  const label = labelOverride ?? `${base}/${quote}`;
  const extra = kind === 'stock' ? ' stock xstock equity shares' : '';
  const search = `${id} ${native} ${base}${quote} ${label} ${wsname ?? ''} ${name ?? ''}${extra}`.toLowerCase();
  return { sourceId, id, native, base, quote, label, wsname, kind, search, name };
}

function rowToInfo(sourceId: string, row: CacheRow): SymbolInfo {
  const kind: AssetKind = row[5] === 's' ? 'stock' : 'crypto';
  const name = row[6] || undefined;
  const labelOverride = sourceId === 'yahoo' ? row[0] : undefined;
  return makeInfo(sourceId, row[0], row[1], row[2], row[3], row[4], kind, name, labelOverride);
}

function infoToRow(item: SymbolInfo): CacheRow {
  const kind = item.kind === 'stock' ? 's' : '';
  return [item.id, item.native, item.base, item.quote, item.wsname ?? '', kind, item.name ?? ''];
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

export function formatPairLabel(sourceId: string, pairId: string): string {
  if (sourceId === 'binance') {
    const hit = lookupSymbol(sourceId, pairId);
    if (hit) return hit.label;
    return splitPairLabel(fallbackNative('binance', pairId));
  }
  if (sourceId === 'yahoo') {
    const y = YAHOO_STOCKS.find((s) => s.id === pairId);
    if (y?.label) return y.label;
  }
  if (sourceId === 'calc') {
    const c = CALC_PAIRS.find((p) => p.id === pairId);
    if (c) return c.id.includes('.') ? c.id : c.label;
  }
  const known = PAIR_LABELS[pairId];
  if (known) return known;
  const hit = lookupSymbol(sourceId, pairId);
  if (hit) return hit.label;
  if (sourceId === 'dex') return lookupDexPair(pairId)?.label ?? splitPairLabel(pairId);
  return splitPairLabel(pairId);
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

function parseKrakenPairs(
  result: Record<string, Record<string, unknown>> | undefined,
  kind: AssetKind,
): SymbolInfo[] {
  const items: SymbolInfo[] = [];
  for (const [key, row] of Object.entries(result ?? {})) {
    if (key.endsWith('.d')) continue;
    const status = String(row.status ?? 'online');
    if (status && status !== 'online') continue;
    const altname = String(row.altname ?? key);
    const wsname = typeof row.wsname === 'string' ? row.wsname : undefined;
    let base: string;
    let quote: string;
    if (wsname && wsname.includes('/')) {
      const [b, q] = wsname.split('/');
      base = krakenAsset(b ?? '');
      quote = krakenAsset(q ?? '');
    } else {
      base = krakenAsset(String(row.base ?? ''));
      quote = krakenAsset(String(row.quote ?? ''));
    }
    if (!base || !quote) continue;
    if (kind === 'stock') {
      // Keep tradable xStocks (AAPLx). Skip parallel *SPV listings that duplicate the same name.
      if (!base.endsWith('x') || base.endsWith('SPV') || /SPV$/i.test(altname)) continue;
    }
    const id = kind === 'crypto' && base === 'BTC' && altname.startsWith('XBT') ? altname.replace(/^XBT/, 'BTC') : altname;
    items.push(makeInfo('kraken', id, altname, base, quote, wsname ?? `${base}/${quote}`, kind));
  }
  return items;
}

async function fetchKraken(): Promise<SymbolInfo[]> {
  const spot = await fetchJson<{ error?: string[]; result?: Record<string, Record<string, unknown>> }>(
    'https://api.kraken.com/0/public/AssetPairs',
  );
  if (spot.error?.length) throw new Error(spot.error.join(', '));
  const items = parseKrakenPairs(spot.result, 'crypto');
  try {
    const stocks = await fetchJson<{ error?: string[]; result?: Record<string, Record<string, unknown>> }>(
      'https://api.kraken.com/0/public/AssetPairs?aclass_base=tokenized_asset',
    );
    if (!stocks.error?.length) items.push(...parseKrakenPairs(stocks.result, 'stock'));
  } catch {
    // Tokenized list is optional: a failure must not hide spot pairs.
  }
  return items;
}

async function fetchBinance(): Promise<SymbolInfo[]> {
  const data = await fetchJson<{ symbols?: Array<Record<string, unknown>> }>('https://api.binance.com/api/v3/exchangeInfo');
  const items: SymbolInfo[] = [];
  for (const row of data.symbols ?? []) {
    if (row.status !== 'TRADING') continue;
    const permissions = Array.isArray(row.permissions) ? (row.permissions as string[]) : [];
    const sets = Array.isArray(row.permissionSets) ? (row.permissionSets as string[][]) : [];
    const spotAllowed = row.isSpotTradingAllowed === true || permissions.includes('SPOT') || sets.some((s) => s.includes('SPOT'));
    const explicitlyNonSpot = row.isSpotTradingAllowed === false && !permissions.includes('SPOT') && !sets.some((s) => s.includes('SPOT'));
    if (explicitlyNonSpot) continue;
    if (!spotAllowed && (permissions.length || sets.length)) continue;
    const symbol = String(row.symbol ?? '');
    const base = String(row.baseAsset ?? '');
    const quote = String(row.quoteAsset ?? '');
    if (!symbol || !base || !quote) continue;
    items.push(makeInfo('binance', symbol, symbol, base, quote));
  }
  return items;
}

async function fetchCoinbase(): Promise<SymbolInfo[]> {
  const rows = await fetchJson<Array<Record<string, unknown>>>('https://api.exchange.coinbase.com/products');
  const items: SymbolInfo[] = [];
  for (const row of rows) {
    if (row.status && row.status !== 'online') continue;
    if (row.trading_disabled === true || row.disabled === true) continue;
    const native = String(row.id ?? '');
    const base = String(row.base_currency ?? '');
    const quote = String(row.quote_currency ?? '');
    if (!native || !base || !quote) continue;
    const id = native.replace(/-/g, '');
    items.push(makeInfo('coinbase', id, native, base, quote));
  }
  return items;
}

/** Static list: Bitstamp trading-pairs-info is blocked by CORS in the browser. */
const BITSTAMP_PAIRS: [string, string, string, string][] = [
  ['BTCUSD', 'btcusd', 'BTC', 'USD'],
  ['BTCEUR', 'btceur', 'BTC', 'EUR'],
  ['BTCGBP', 'btcgbp', 'BTC', 'GBP'],
  ['BTCUSDT', 'btcusdt', 'BTC', 'USDT'],
  ['ETHUSD', 'ethusd', 'ETH', 'USD'],
  ['ETHEUR', 'etheur', 'ETH', 'EUR'],
  ['ETHGBP', 'ethgbp', 'ETH', 'GBP'],
  ['ETHBTC', 'ethbtc', 'ETH', 'BTC'],
  ['XRPUSD', 'xrpusd', 'XRP', 'USD'],
  ['XRPEUR', 'xrpeur', 'XRP', 'EUR'],
  ['XRPBTC', 'xrpbtc', 'XRP', 'BTC'],
  ['SOLUSD', 'solusd', 'SOL', 'USD'],
  ['SOLEUR', 'soleur', 'SOL', 'EUR'],
  ['USDTUSD', 'usdtusd', 'USDT', 'USD'],
  ['USDTEUR', 'usdteur', 'USDT', 'EUR'],
  ['USDCUSD', 'usdcusd', 'USDC', 'USD'],
  ['LTCUSD', 'ltcusd', 'LTC', 'USD'],
  ['LTCEUR', 'ltceur', 'LTC', 'EUR'],
  ['BCHUSD', 'bchusd', 'BCH', 'USD'],
  ['ADAUSD', 'adausd', 'ADA', 'USD'],
  ['ADAEUR', 'adaeur', 'ADA', 'EUR'],
  ['DOGEUSD', 'dogeusd', 'DOGE', 'USD'],
  ['LINKUSD', 'linkusd', 'LINK', 'USD'],
  ['DOTUSD', 'dotusd', 'DOT', 'USD'],
  ['AVAXUSD', 'avaxusd', 'AVAX', 'USD'],
  ['XLMUSD', 'xlmusd', 'XLM', 'USD'],
];

function bitstampFallback(): SymbolInfo[] {
  return BITSTAMP_PAIRS.map(([id, native, base, quote]) => makeInfo('bitstamp', id, native, base, quote));
}

/** trading-pairs-info has no CORS header. Try it, and keep the static list when the browser blocks it. */
async function fetchBitstamp(): Promise<SymbolInfo[]> {
  try {
    const rows = await fetchJson<Array<Record<string, unknown>>>('https://www.bitstamp.net/api/v2/trading-pairs-info/');
    const items: SymbolInfo[] = [];
    for (const row of rows) {
      const trading = String(row.trading ?? 'Enabled');
      if (trading && trading.toLowerCase() === 'disabled') continue;
      const name = String(row.name ?? '');
      const native = String(row.url_symbol ?? '');
      const [base, quote] = name.split('/');
      if (!base || !quote || !native) continue;
      items.push(makeInfo('bitstamp', `${base}${quote}`.toUpperCase(), native.toLowerCase(), base.toUpperCase(), quote.toUpperCase()));
    }
    if (items.length) return items;
  } catch {
    /* CORS or network: the static list still lets search and charts work. */
  }
  return bitstampFallback();
}

function fetchTreasury(): Promise<SymbolInfo[]> {
  return Promise.resolve(
    TREASURY_PAIRS.map((p) => makeInfo('treasury', p.id, p.id, p.id, 'USD', undefined, 'stock', p.label, p.label)),
  );
}

function fetchYahoo(): Promise<SymbolInfo[]> {
  return Promise.resolve(
    YAHOO_STOCKS.map((s) => makeInfo('yahoo', s.id, s.id, s.id, 'USD', undefined, 'stock', s.name, s.label ?? s.id)),
  );
}

function fetchCalc(): Promise<SymbolInfo[]> {
  return Promise.resolve(
    CALC_PAIRS.map((p) => makeInfo('calc', p.id, p.native, p.id.split('.')[0]!, p.id.includes('.') ? 'MC%' : 'XRP', undefined, 'crypto', p.label, p.label)),
  );
}

function fetchDex(): Promise<SymbolInfo[]> {
  const networkId = loadDexNetworkId();
  const items = defaultPairsForNetwork(networkId).map((p) => {
    const ref = lookupDexPair(p.id);
    return makeInfo('dex', p.id, p.native, ref?.base ?? p.label.split('/')[0] ?? p.id, ref?.quote ?? p.label.split('/')[1] ?? '', undefined, 'crypto', ref?.networkId, p.label);
  });
  return Promise.resolve(items);
}

const FETCHERS: Record<string, () => Promise<SymbolInfo[]>> = {
  kraken: fetchKraken,
  binance: fetchBinance,
  coinbase: fetchCoinbase,
  bitstamp: fetchBitstamp,
  yahoo: fetchYahoo,
  treasury: fetchTreasury,
  dex: fetchDex,
  calc: fetchCalc,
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
  const ids = Object.keys(FETCHERS);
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
const VENUE_RANK: Record<string, number> = { kraken: 0, coinbase: 1, binance: 2, bitstamp: 3, yahoo: 4, dex: 5, calc: 6 };

function quoteRank(quote: string): number {
  const q = quote.toUpperCase().replace(/^Z(?=[A-Z]{3}$)/, '');
  if (q === 'USD' || q === '') return 0;
  if (STABLE_QUOTES.has(q)) return 1;
  if (FIAT_QUOTES.has(q)) return 2;
  return 3;
}

export function searchSymbols(
  query: string,
  filter: SourceFilter,
  items: SymbolInfo[],
  limit = 100,
  category: CategoryFilter = 'all',
): SymbolInfo[] {
  const q = query.trim().toLowerCase().replace(/[-_/]/g, '');
  let pool = filter === 'all' ? items : items.filter((s) => s.sourceId === filter);
  if (category === 'crypto') pool = pool.filter((s) => s.kind !== 'stock');
  if (category === 'stocks') pool = pool.filter((s) => s.kind === 'stock');
  if (!q) {
    if (category === 'stocks') {
      const curated = pool.filter((s) => s.sourceId === 'yahoo');
      const rest = pool.filter((s) => s.sourceId !== 'yahoo');
      return [...curated, ...rest].slice(0, limit);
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
