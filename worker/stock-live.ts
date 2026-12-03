// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Live stock bars for /api/stock-live.
 * The Finnhub token is read only from env.FINNHUB_API_KEY. It is never written
 * into a response, a cache key, or an error string. Without the key, USA and
 * EU daily bars fall back to Yahoo Finance.
 */

export interface StockLiveEnv {
  FINNHUB_API_KEY?: string;
}

export interface StockCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StockQuery {
  symbol: string;
  region: 'USA' | 'EU' | 'PL';
  interval: string;
  prepost: boolean;
}

export interface StockLiveBody {
  symbol: string;
  region: StockQuery['region'];
  interval: string;
  base: string;
  source: 'finnhub' | 'yahoo' | 'stooq';
  candles: StockCandle[];
}

const INTERVALS = new Set(['1m', '3m', '5m', '15m', '30m', '45m', '1h', '2h', '3h', '4h', '1D', '2D', '3D', '1W', '1M']);

const YAHOO_HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'] as const;
const UA = 'Swapwick/0.2 (https://swapwick.com/)';

const YAHOO_QUERY: Record<string, { interval: string; range: string }> = {
  '1m': { interval: '1m', range: '7d' },
  '5m': { interval: '5m', range: '60d' },
  '15m': { interval: '15m', range: '60d' },
  '30m': { interval: '30m', range: '60d' },
  '1h': { interval: '1h', range: '3mo' },
  '1D': { interval: '1d', range: '5d' },
};

const STOOQ_I: Record<string, string> = { '1m': '1', '5m': '5', '15m': '15', '30m': '30', '1h': '60' };

export function stockLiveTtl(interval: string): number {
  if (interval === '1m' || interval === '3m' || interval === '5m') return 60;
  return 300;
}

export function stockBaseInterval(interval: string): string {
  if (interval === '1D' || interval === '2D' || interval === '3D' || interval === '1W' || interval === '1M') return '1D';
  if (interval === '1m' || interval === '3m') return '1m';
  if (interval === '5m') return '5m';
  if (interval === '15m' || interval === '45m') return '15m';
  if (interval === '30m') return '30m';
  return '1h';
}

export function stockCacheKey(query: StockQuery): string {
  const pre = query.prepost ? '1' : '0';
  return `https://opencharts-proxy.cache/api/stock-live?symbol=${encodeURIComponent(query.symbol)}&region=${query.region}&interval=${encodeURIComponent(query.interval)}&prepost=${pre}`;
}

function normalizeInterval(raw: string): string | null {
  if (raw === '1M') return '1M';
  const lower = raw.toLowerCase();
  if (lower === '1d') return '1D';
  if (lower === '2d') return '2D';
  if (lower === '3d') return '3D';
  if (lower === '1w') return '1W';
  if (INTERVALS.has(lower)) return lower;
  if (INTERVALS.has(raw)) return raw;
  return null;
}

export function parseStockLiveQuery(url: URL): { query: StockQuery } | { error: string } {
  const allowed = new Set(['symbol', 'region', 'interval', 'prepost']);
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key)) return { error: `Unknown query parameter: ${key}` };
  }
  const symbol = (url.searchParams.get('symbol') ?? '').trim();
  const regionRaw = (url.searchParams.get('region') ?? '').trim().toUpperCase();
  const intervalRaw = url.searchParams.get('interval') ?? '';
  const preRaw = (url.searchParams.get('prepost') ?? '0').trim().toLowerCase();
  if (!symbol) return { error: 'Missing symbol' };
  if (!/^[A-Za-z0-9.^=-]{1,20}$/.test(symbol)) return { error: 'Invalid symbol' };
  if (regionRaw !== 'USA' && regionRaw !== 'EU' && regionRaw !== 'PL') return { error: 'Invalid region' };
  const interval = normalizeInterval(intervalRaw);
  if (!interval) return { error: 'Invalid interval' };
  if (!/^(0|1|true|false)$/.test(preRaw)) return { error: 'Invalid prepost' };
  const prepost = regionRaw === 'PL' ? false : preRaw === '1' || preRaw === 'true';
  const normalized = regionRaw === 'PL' ? symbol.toUpperCase().replace(/\.WA$/, '') : symbol.toUpperCase();
  return { query: { symbol: normalized, region: regionRaw, interval, prepost } };
}

function isCandle(c: StockCandle): boolean {
  return [c.time, c.open, c.high, c.low, c.close, c.volume].every(Number.isFinite) && c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0 && c.high >= c.low && c.volume >= 0;
}

export function utcMidnight(time: number): number {
  const d = new Date(time * 1000);
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000);
}

function yahooSymbol(query: StockQuery): string {
  if (query.region === 'PL') return `${query.symbol}.WA`;
  return query.symbol;
}

function finnhubSymbol(symbol: string): string {
  return symbol.replace(/-/g, '.');
}

async function readText(doFetch: typeof fetch, url: string, accept: string): Promise<string | null> {
  try {
    const res = await doFetch(url, { method: 'GET', headers: { Accept: accept, 'User-Agent': UA } });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || text.includes('<html') || text.includes('<!DOCTYPE')) return null;
    return text;
  } catch {
    return null;
  }
}

function candlesFromYahooChart(data: unknown): StockCandle[] {
  const result = (data as { chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<Record<string, Array<number | null>>> } }> } })?.chart?.result?.[0];
  if (!result) return [];
  const ts = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0];
  if (!quote) return [];
  const candles: StockCandle[] = [];
  for (let i = 0; i < ts.length; i++) {
    const candle: StockCandle = {
      time: Number(ts[i]),
      open: Number(quote.open?.[i]),
      high: Number(quote.high?.[i]),
      low: Number(quote.low?.[i]),
      close: Number(quote.close?.[i]),
      volume: Number(quote.volume?.[i] ?? 0),
    };
    if (!Number.isFinite(candle.volume) || candle.volume < 0) candle.volume = 0;
    if (isCandle(candle)) candles.push(candle);
  }
  candles.sort((a, b) => a.time - b.time);
  return candles;
}

async function fetchYahoo(query: StockQuery, base: string, doFetch: typeof fetch): Promise<StockCandle[]> {
  const spec = YAHOO_QUERY[base];
  if (!spec) return [];
  const params = new URLSearchParams({
    interval: spec.interval,
    range: spec.range,
    includePrePost: query.prepost ? 'true' : 'false',
  });
  const path = `/v8/finance/chart/${encodeURIComponent(yahooSymbol(query))}?${params.toString()}`;
  for (const host of YAHOO_HOSTS) {
    const text = await readText(doFetch, `${host}${path}`, 'application/json');
    if (!text) continue;
    try {
      const candles = candlesFromYahooChart(JSON.parse(text));
      if (candles.length) return candles;
    } catch {
      /* try the other host */
    }
  }
  return [];
}

async function fetchFinnhubDaily(symbol: string, apiKey: string, doFetch: typeof fetch): Promise<StockCandle | null> {
  const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(finnhubSymbol(symbol))}&token=${encodeURIComponent(apiKey)}`;
  let data: { c?: number; h?: number; l?: number; o?: number; t?: number } | null = null;
  try {
    const res = await doFetch(url, { method: 'GET', headers: { Accept: 'application/json', 'User-Agent': UA } });
    if (!res.ok) return null;
    data = (await res.json()) as { c?: number; h?: number; l?: number; o?: number; t?: number };
  } catch {
    return null;
  }
  const close = Number(data?.c);
  const high = Number(data?.h);
  const low = Number(data?.l);
  const open = Number(data?.o);
  const time = Number(data?.t);
  if (!Number.isFinite(close) || close <= 0 || !Number.isFinite(time) || time <= 0) return null;
  const candle: StockCandle = {
    time: utcMidnight(time),
    open: Number.isFinite(open) && open > 0 ? open : close,
    high: Number.isFinite(high) && high > 0 ? high : close,
    low: Number.isFinite(low) && low > 0 ? low : close,
    close,
    volume: 0,
  };
  candle.high = Math.max(candle.high, candle.open, candle.close);
  candle.low = Math.min(candle.low, candle.open, candle.close);
  return isCandle(candle) ? candle : null;
}

function parseStooqNumber(raw: string): number {
  const n = Number(raw.trim().replace(',', '.'));
  return n;
}

function warsawToUnix(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm, ss] = time.split(':').map(Number);
  const utcGuess = Date.UTC(y!, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, ss ?? 0);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Warsaw',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(utcGuess)).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return Math.floor((utcGuess - (asUtc - utcGuess)) / 1000);
}

export function candlesFromStooq(text: string, daily: boolean): StockCandle[] {
  const lines = text.trim().split(/\r?\n/).filter((line) => line && !line.startsWith('<') && !/^symbol/i.test(line) && !/^date/i.test(line));
  const candles: StockCandle[] = [];
  for (const line of lines) {
    const cols = line.split(/[,;]/).map((c) => c.trim());
    if (cols.length < 5) continue;
    let date = cols[0] ?? '';
    let time = '';
    let openI = 1;
    if (/^\d{8}$/.test(date)) date = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!daily && cols.length >= 6 && /^\d{1,2}:\d{2}/.test(cols[1] ?? '')) {
      time = cols[1]!.length === 5 ? `${cols[1]}:00` : cols[1]!;
      openI = 2;
    }
    const open = parseStooqNumber(cols[openI] ?? '');
    const high = parseStooqNumber(cols[openI + 1] ?? '');
    const low = parseStooqNumber(cols[openI + 2] ?? '');
    const close = parseStooqNumber(cols[openI + 3] ?? '');
    const volume = parseStooqNumber(cols[openI + 4] ?? '0');
    const stamp = daily || !time ? utcMidnight(Date.parse(`${date}T00:00:00Z`) / 1000) : warsawToUnix(date, time);
    const candle: StockCandle = { time: stamp, open, high, low, close, volume: Number.isFinite(volume) && volume > 0 ? volume : 0 };
    if (isCandle(candle)) candles.push(candle);
  }
  candles.sort((a, b) => a.time - b.time);
  return candles;
}

async function fetchStooq(query: StockQuery, base: string, doFetch: typeof fetch): Promise<StockCandle[]> {
  const daily = base === '1D';
  const i = daily ? 'd' : STOOQ_I[base];
  if (!i) return [];
  const symbol = query.symbol.toLowerCase();
  const hosts = ['https://stooq.com', 'https://stooq.pl'];
  for (const host of hosts) {
    const url = `${host}/q/d/l/?s=${encodeURIComponent(symbol)}.pl&i=${i}`;
    const text = await readText(doFetch, url, 'text/csv,text/plain,*/*');
    if (!text) continue;
    const candles = candlesFromStooq(text, daily);
    if (candles.length) return daily ? candles.slice(-1) : candles;
  }
  return [];
}

export async function loadStockCandles(
  query: StockQuery,
  env: StockLiveEnv | undefined,
  doFetch: typeof fetch = fetch,
  options?: { allowFinnhub?: boolean },
): Promise<StockLiveBody> {
  const base = stockBaseInterval(query.interval);
  const key = (env?.FINNHUB_API_KEY ?? '').trim();
  const allowFinnhub = options?.allowFinnhub !== false;
  let candles: StockCandle[] = [];
  let source: StockLiveBody['source'] = 'yahoo';

  if (query.region === 'PL') {
    candles = await fetchStooq(query, base, doFetch);
    source = 'stooq';
    if (!candles.length) {
      candles = await fetchYahoo(query, base, doFetch);
      source = 'yahoo';
    }
  } else if (allowFinnhub && base === '1D' && key && !query.symbol.includes('.')) {
    const bar = await fetchFinnhubDaily(query.symbol, key, doFetch);
    if (bar) {
      candles = [bar];
      source = 'finnhub';
    } else {
      const yahoo = await fetchYahoo(query, '1D', doFetch);
      candles = yahoo.length ? [yahoo[yahoo.length - 1]!] : [];
      if (candles[0]) candles[0] = { ...candles[0], time: utcMidnight(candles[0].time) };
      source = 'yahoo';
    }
  } else {
    candles = await fetchYahoo(query, base, doFetch);
    source = 'yahoo';
    if (base === '1D' && candles.length) {
      const last = candles[candles.length - 1]!;
      candles = [{ ...last, time: utcMidnight(last.time) }];
    }
  }

  if (!candles.length) throw new Error('No live stock data');
  return { symbol: query.symbol, region: query.region, interval: query.interval, base, source, candles };
}
