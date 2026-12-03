// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { monthStartUtc, weekStartUtc } from '../sources/aggregate';
import type { Candle } from '../sources/types';

export interface FlowCandle extends Candle {
  /** Binance kline taker buy base volume (index 9). Exact delta is 2×this − volume. */
  takerBuyBase?: number;
}

export type CvdReset = 'session' | 'week' | 'month' | 'none';

export interface CvdBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  delta: number;
  exact: boolean;
  reset: boolean;
}

export interface CvdDivergence {
  time: number;
  kind: 'higher-high' | 'lower-low';
}

/** Binance klines: taker buy base volume is aggressive buy. */
export function binanceTakerDelta(volume: number, takerBuyBase: number): number {
  return 2 * takerBuyBase - volume;
}

/** Close position inside the range. Not order flow. Flat candles contribute nothing. */
export function approximateDelta(candle: Candle): number {
  const span = candle.high - candle.low;
  if (!(span > 0) || !Number.isFinite(candle.volume)) return 0;
  return (candle.volume * ((candle.close - candle.low) - (candle.high - candle.close))) / span;
}

export function defaultCvdReset(interval: string): CvdReset {
  if (interval === '1D' || interval === '1W' || interval === '1M' || /^\d+D$/.test(interval)) return 'none';
  return 'session';
}

export function resolveCvdReset(mode: string | undefined, interval: string): CvdReset {
  if (mode === 'session' || mode === 'week' || mode === 'month' || mode === 'none') return mode;
  return defaultCvdReset(interval);
}

function utcDay(time: number): string {
  const d = new Date(time * 1000);
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
}

export function cvdPeriodId(time: number, reset: CvdReset): string {
  if (reset === 'none') return 'all';
  if (reset === 'month') return String(monthStartUtc(time));
  if (reset === 'week') return String(weekStartUtc(time));
  return utcDay(time);
}

export function candleDelta(candle: FlowCandle, quote: boolean): { delta: number; exact: boolean } {
  const exact = typeof candle.takerBuyBase === 'number' && Number.isFinite(candle.takerBuyBase);
  let delta = exact ? binanceTakerDelta(candle.volume, candle.takerBuyBase!) : approximateDelta(candle);
  if (!Number.isFinite(delta)) delta = 0;
  if (quote && Number.isFinite(candle.close)) delta *= candle.close;
  return { delta, exact };
}

function ema(values: number[], period: number): number[] {
  const out: number[] = [];
  const k = 2 / (period + 1);
  let prev = values[0] ?? 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] ?? 0;
    prev = i === 0 ? v : v * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function pivotIndexes(values: number[], lookback: number, highs: boolean): number[] {
  const out: number[] = [];
  for (let i = lookback; i < values.length - lookback; i++) {
    let ok = true;
    for (let j = i - lookback; j <= i + lookback; j++) {
      if (j === i) continue;
      if (highs ? values[j]! > values[i]! : values[j]! < values[i]!) {
        ok = false;
        break;
      }
    }
    if (ok) out.push(i);
  }
  return out;
}

export function cvdDivergences(candles: Candle[], bars: CvdBar[], lookback = 5): CvdDivergence[] {
  if (candles.length < lookback * 2 + 1 || bars.length !== candles.length) return [];
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const cvd = bars.map((b) => b.close);
  const out: CvdDivergence[] = [];
  const priceHigh = pivotIndexes(highs, lookback, true);
  for (let i = 1; i < priceHigh.length; i++) {
    const a = priceHigh[i - 1]!;
    const b = priceHigh[i]!;
    if (highs[b]! > highs[a]! && cvd[b]! < cvd[a]!) out.push({ time: candles[b]!.time, kind: 'higher-high' });
  }
  const priceLow = pivotIndexes(lows, lookback, false);
  for (let i = 1; i < priceLow.length; i++) {
    const a = priceLow[i - 1]!;
    const b = priceLow[i]!;
    if (lows[b]! < lows[a]! && cvd[b]! > cvd[a]!) out.push({ time: candles[b]!.time, kind: 'lower-low' });
  }
  return out;
}

export interface CvdBuild {
  bars: CvdBar[];
  exact: boolean;
  ema: number[] | null;
  divergences: CvdDivergence[];
}

interface CvdCache {
  key: string;
  build: CvdBuild;
  periods: string[];
  /** Every bar except the last one came from exchange aggressor volume. */
  headExact: boolean;
}

let cache: CvdCache | null = null;

export function resetCvdCacheForTests(): void {
  cache = null;
}

function buildFrom(candles: FlowCandle[], reset: CvdReset, quote: boolean, start: number, seed: number): CvdBar[] {
  const out: CvdBar[] = [];
  let cursor = seed;
  let period = start > 0 ? cvdPeriodId(candles[start - 1]!.time, reset) : '';
  for (let i = start; i < candles.length; i++) {
    const candle = candles[i]!;
    const next = cvdPeriodId(candle.time, reset);
    const isReset = i === start ? start === 0 || next !== period : next !== period;
    period = next;
    if (isReset) cursor = 0;
    const { delta, exact } = candleDelta(candle, quote);
    const open = cursor;
    const close = open + delta;
    out.push({
      time: candle.time,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      delta,
      exact,
      reset: isReset && i > 0,
    });
    cursor = close;
  }
  return out;
}

function stepEma(prev: number, value: number, period: number): number {
  const k = 2 / (period + 1);
  return value * k + prev * (1 - k);
}

export function buildSwapwickCvd(
  candles: FlowCandle[],
  reset: CvdReset,
  quote: boolean,
  emaPeriod: number | null,
  divergences: boolean,
): CvdBuild {
  const last = candles[candles.length - 1];
  const prefix = `${reset}|${quote ? 1 : 0}|${emaPeriod ?? 0}|${divergences ? 1 : 0}|`;
  const key = `${prefix}${candles.length}|${candles[0]?.time ?? 0}|${last?.time ?? 0}|${last?.volume ?? 0}|${last?.close ?? 0}|${last?.high ?? 0}|${last?.low ?? 0}|${last?.takerBuyBase ?? ''}`;
  if (cache?.key === key) return cache.build;

  let bars: CvdBar[];
  let periods: string[];
  let headExact = false;
  let emaValues: number[] | null = null;
  const saved = cache;
  const canTail =
    saved &&
    saved.key.startsWith(prefix) &&
    candles.length > 0 &&
    saved.build.bars.length > 0 &&
    candles[0]!.time === saved.build.bars[0]!.time &&
    (candles.length === saved.periods.length || candles.length === saved.periods.length + 1);
  const wantEma = emaPeriod != null && emaPeriod >= 2;
  if (canTail && candles.length === saved!.periods.length + 1) {
    const seed = saved!.build.bars[saved!.build.bars.length - 1]!.close;
    const tail = buildFrom(candles, reset, quote, candles.length - 1, seed);
    bars = saved!.build.bars.concat(tail);
    periods = saved!.periods.concat(cvdPeriodId(candles[candles.length - 1]!.time, reset));
    headExact = saved!.build.exact;
    if (wantEma && saved!.build.ema) {
      const prev = saved!.build.ema[saved!.build.ema.length - 1] ?? tail[0]!.close;
      emaValues = saved!.build.ema.concat(stepEma(prev, tail[0]!.close, emaPeriod!));
    }
  } else if (
    canTail &&
    candles.length === saved!.periods.length &&
    candles[candles.length - 1]!.time === saved!.build.bars[saved!.build.bars.length - 1]!.time
  ) {
    const i = candles.length - 1;
    const seed = i === 0 ? 0 : saved!.build.bars[i - 1]!.close;
    const tail = buildFrom(candles, reset, quote, i, seed);
    bars = saved!.build.bars.slice(0, i).concat(tail);
    periods = saved!.periods;
    headExact = saved!.headExact;
    if (wantEma && saved!.build.ema && saved!.build.ema.length === bars.length) {
      const prev = i === 0 ? tail[0]!.close : saved!.build.ema[i - 1]!;
      const next = i === 0 ? tail[0]!.close : stepEma(prev, tail[0]!.close, emaPeriod!);
      emaValues = saved!.build.ema.slice(0, i).concat(next);
    }
  } else {
    bars = buildFrom(candles, reset, quote, 0, 0);
    periods = candles.map((c) => cvdPeriodId(c.time, reset));
    headExact = bars.length <= 1 || bars.slice(0, -1).every((b) => b.exact);
  }

  const lastBar = bars[bars.length - 1];
  if (!emaValues && wantEma) emaValues = ema(bars.map((b) => b.close), emaPeriod!);
  const build: CvdBuild = {
    bars,
    exact: bars.length > 0 && headExact && lastBar!.exact,
    ema: emaValues,
    divergences: divergences ? cvdDivergences(candles, bars, 5) : [],
  };
  cache = { key, build, periods, headExact };
  return build;
}

export function compactVolume(value: number): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(2)}K`;
  return `${sign}${abs.toFixed(abs >= 100 ? 0 : 2)}`;
}

export function swapwickCvdLegend(reset: CvdReset, exact: boolean, market: string): string {
  const period = reset === 'none' ? 'All' : reset[0]!.toUpperCase() + reset.slice(1);
  if (!exact) return `Swapwick CVD (${period}, approx.)`;
  return `Swapwick CVD (${period}, ${market || 'exchange'})`;
}
