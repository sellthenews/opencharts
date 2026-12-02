// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { STOCKS_PROXY_UNCONFIGURED, getStocksProxyUrl } from '../config';
import { aggregateCandles, isValidCandle, sortDedup } from './aggregate';
import { fetchJson } from './http';
import { intervalSeconds } from './intervals';
import type { StockIndexEntry } from './stock-index';
import { loadStockMap } from './stock-index';
import type { Candle, CandleQuery, IntervalId } from './types';

interface HistoryFile {
  t?: number[];
  o?: number[];
  h?: number[];
  l?: number[];
  c?: number[];
  v?: number[];
  candles?: Candle[];
}

export interface LivePayload {
  candles: Candle[];
  /** Candle size returned by the Worker. Finer than `interval` when the chart aggregates. */
  base: string;
  source?: string;
}

const historyMem = new Map<string, Candle[]>();
const historyInflight = new Map<string, Promise<Candle[]>>();

function dataUrl(file: string): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : './';
  return `${base}data/${file}`;
}

export function isDailyInterval(interval: string): boolean {
  if (interval === '1D' || interval === '2D' || interval === '3D' || interval === '1W' || interval === '1M') return true;
  const sec = intervalSeconds(interval);
  return sec !== null && sec >= 86400;
}

/** Native series the live endpoint can return before the chart aggregates 3m, 45m, 2H, 3H and 4H. */
export function stockBaseInterval(interval: string): string {
  if (isDailyInterval(interval)) return '1D';
  if (interval === '1m' || interval === '3m') return '1m';
  if (interval === '5m') return '5m';
  if (interval === '15m' || interval === '45m') return '15m';
  if (interval === '30m') return '30m';
  return '1h';
}

export function utcDay(time: number): number {
  const d = new Date(time * 1000);
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000);
}

export function candlesFromHistory(body: HistoryFile | Candle[] | null | undefined): Candle[] {
  if (!body) return [];
  if (Array.isArray(body)) return sortDedup(body);
  if (Array.isArray(body.candles)) return sortDedup(body.candles);
  const t = body.t ?? [];
  const o = body.o ?? [];
  const h = body.h ?? [];
  const l = body.l ?? [];
  const c = body.c ?? [];
  const v = body.v ?? [];
  const candles: Candle[] = [];
  for (let i = 0; i < t.length; i++) {
    const candle = {
      time: Number(t[i]),
      open: Number(o[i]),
      high: Number(h[i]),
      low: Number(l[i]),
      close: Number(c[i]),
      volume: Number(v[i] ?? 0),
    };
    if (isValidCandle(candle)) candles.push(candle);
  }
  return sortDedup(candles);
}

export function candlesFromLive(body: unknown): LivePayload {
  const rec = (body ?? {}) as { candles?: unknown; base?: unknown };
  const candles = Array.isArray(rec.candles) ? sortDedup(rec.candles as Candle[]) : [];
  return { candles, base: typeof rec.base === 'string' ? rec.base : '', source: typeof (rec as { source?: unknown }).source === 'string' ? (rec as { source: string }).source : undefined };
}

/** Replace the session day with the live daily bar, or append it when it is newer. */
export function mergeDailyCandle(history: Candle[], live: Candle | null | undefined): Candle[] {
  if (!live || !isValidCandle(live)) return history;
  const day = utcDay(live.time);
  const bar: Candle = { ...live, time: day };
  const kept = history.filter((c) => utcDay(c.time) !== day);
  kept.push(bar);
  kept.sort((a, b) => a.time - b.time);
  return kept;
}

function sliceCandles(candles: Candle[], opts?: CandleQuery): Candle[] {
  let out = candles;
  if (opts?.before !== undefined) out = out.filter((c) => c.time < opts.before!);
  if (opts?.limit && out.length > opts.limit) out = out.slice(-opts.limit);
  return out;
}

export async function loadDailyHistory(symbol: string): Promise<Candle[]> {
  const key = symbol.toUpperCase();
  const cached = historyMem.get(key);
  if (cached) return cached;
  let task = historyInflight.get(key);
  if (!task) {
    task = (async () => {
      try {
        const res = await fetch(dataUrl(`stocks/${encodeURIComponent(symbol)}.json`));
        if (!res.ok) {
          historyMem.set(key, []);
          return [];
        }
        const candles = candlesFromHistory((await res.json()) as HistoryFile);
        historyMem.set(key, candles);
        return candles;
      } catch {
        historyMem.set(key, []);
        return [];
      } finally {
        historyInflight.delete(key);
      }
    })();
    historyInflight.set(key, task);
  }
  return task;
}

async function fetchLive(entry: StockIndexEntry, interval: string, includePrePost: boolean): Promise<LivePayload> {
  const base = getStocksProxyUrl();
  if (!base) throw new Error(STOCKS_PROXY_UNCONFIGURED);
  const params = new URLSearchParams({
    symbol: entry.symbol,
    region: entry.region,
    interval,
    prepost: includePrePost ? '1' : '0',
  });
  const body = await fetchJson<unknown>(`${base}/api/stock-live?${params.toString()}`);
  return candlesFromLive(body);
}

export async function findListedStock(pairId: string): Promise<StockIndexEntry | undefined> {
  const map = await loadStockMap();
  return map.get(pairId.toUpperCase());
}

/**
 * Daily charts read the static history and splice in today's bar.
 * Intraday charts read /api/stock-live and aggregate 45m, 2H, 3H and 4H here.
 */
export async function fetchHybridCandles(entry: StockIndexEntry, interval: IntervalId, opts?: CandleQuery): Promise<Candle[]> {
  if (isDailyInterval(interval)) {
    const history = await loadDailyHistory(entry.symbol);
    let live: Candle | null = null;
    try {
      const payload = await fetchLive(entry, '1D', Boolean(opts?.includePrePost));
      live = payload.candles.at(-1) ?? null;
    } catch {
      live = null;
    }
    if (!history.length) throw new Error('No stock history');
    let candles = mergeDailyCandle(history, live);
    if (interval !== '1D') candles = aggregateCandles(candles, interval);
    return sliceCandles(candles, opts);
  }
  const payload = await fetchLive(entry, interval, Boolean(opts?.includePrePost));
  if (!payload.candles.length) throw new Error('No intraday stock data');
  let candles = payload.candles;
  if (payload.base && payload.base !== interval) candles = aggregateCandles(candles, interval);
  return sliceCandles(candles, opts);
}
