// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import type { Candle } from '../sources/types';

export type { Candle };

export interface LinePoint {
  time: number;
  value: number;
}

export interface BandPoint {
  time: number;
  mid: number;
  upper: number;
  lower: number;
}

export interface MacdPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

/** Legacy checkbox settings, used only to migrate localStorage. */
export interface IndicatorSettings {
  sma: { on: boolean; period: number };
  ema: { on: boolean; period: number };
  wma: { on: boolean; period: number };
  bb: { on: boolean; period: number; std: number };
  volume: { on: boolean };
  vwap: { on: boolean };
  rsi: { on: boolean; period: number };
  stoch: { on: boolean; kPeriod: number; dPeriod: number };
  atr: { on: boolean; period: number };
  supertrend: { on: boolean; period: number; multiplier: number };
  pivots: { on: boolean };
  ichimoku: { on: boolean };
  adx: { on: boolean; period: number };
  macd: { on: boolean; fast: number; slow: number; signal: number };
}

export const DEFAULT_INDICATORS: IndicatorSettings = {
  sma: { on: false, period: 20 },
  ema: { on: false, period: 20 },
  wma: { on: false, period: 20 },
  bb: { on: false, period: 20, std: 2 },
  volume: { on: false },
  vwap: { on: false },
  rsi: { on: false, period: 14 },
  stoch: { on: false, kPeriod: 14, dPeriod: 3 },
  atr: { on: false, period: 14 },
  supertrend: { on: false, period: 10, multiplier: 3 },
  pivots: { on: false },
  ichimoku: { on: false },
  adx: { on: false, period: 14 },
  macd: { on: false, fast: 12, slow: 26, signal: 9 },
};

export const INDICATOR_STORAGE_KEY = 'opencharts:indicators';

export type IndicatorKind =
  | 'sma'
  | 'ema'
  | 'wma'
  | 'ichimoku'
  | 'supertrend'
  | 'pivots'
  | 'adx'
  | 'rsi'
  | 'macd'
  | 'stoch'
  | 'bb'
  | 'atr'
  | 'volume'
  | 'vwap'
  | 'vwapAnchor'
  | 'vpvr'
  | 'vpfr'
  | 'stochRsi'
  | 'cci'
  | 'sar'
  | 'keltner'
  | 'donchian'
  | 'obv'
  | 'mfi'
  | 'willr'
  | 'roc'
  | 'momentum'
  | 'cmf'
  | 'aroon'
  | 'autoFib'
  | 'autoTrend'
  | 'maOf'
  | 'cvd'
  | 'footprint'
  | 'chop'
  | 'ribbon'
  | 'cumVol'
  | 'swapwickCvd';

export type IndicatorGroupId = 'trend' | 'momentum' | 'volatility' | 'volume' | 'swapwick';

export interface IndicatorParams {
  period?: number;
  std?: number;
  kPeriod?: number;
  dPeriod?: number;
  multiplier?: number;
  fast?: number;
  slow?: number;
  signal?: number;
  start?: number;
  max?: number;
  mode?: string;
  anchor?: number;
  end?: number;
  rows?: number;
  tenkan?: number;
  kijun?: number;
  senkou?: number;
  shift?: number;
  bands?: number;
  highs?: string;
  divergences?: string;
  extensions?: string;
  tf?: string;
  source?: string;
  ma?: string;
  /** RSI: show the upper, middle, and lower level lines, and the background fill. */
  fill?: string;
  /** Comma-separated intervals this indicator is drawn on. Empty means every interval. */
  showOn?: string;
  /** Ribbon lengths, for example 8,13,21,34,55. */
  lengths?: string;
  /** Swapwick CVD: session, week, month, none, or auto. */
  reset?: string;
  /** Swapwick CVD: on shows the per-candle delta histogram. */
  histogram?: string;
}

export interface IndicatorStyle {
  color?: string;
  width?: number;
  maColor?: string;
  upperColor?: string;
  midColor?: string;
  lowerColor?: string;
}

export interface IndicatorInstance {
  id: string;
  kind: IndicatorKind;
  visible: boolean;
  params: IndicatorParams;
  style?: IndicatorStyle;
}

export type IndicatorFieldKey = keyof IndicatorParams;

export interface IndicatorField {
  key: IndicatorFieldKey;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  type?: 'number' | 'select' | 'toggle' | 'text';
  options?: { value: string; label: string }[];
}

export interface IndicatorMeta {
  kind: IndicatorKind;
  name: string;
  short: string;
  aliases: string[];
  group: IndicatorGroupId;
  defaults: IndicatorParams;
  fields: IndicatorField[];
  pane: 'price' | 'osc';
}

export const INDICATOR_GROUPS: { id: IndicatorGroupId; label: string }[] = [
  { id: 'trend', label: 'Trend' },
  { id: 'momentum', label: 'Momentum' },
  { id: 'volatility', label: 'Volatility' },
  { id: 'volume', label: 'Volume' },
  { id: 'swapwick', label: 'Swapwick' },
];

/** Swapwick's own indicators. Add a catalog entry with group `swapwick` and list its kind here. */
export const SWAPWICK_KINDS: readonly IndicatorKind[] = ['swapwickCvd'];

function periodField(label = 'Period'): IndicatorField {
  return { key: 'period', label, min: 2, max: 400, step: 1 };
}

const TF_FIELD: IndicatorField = {
  key: 'tf',
  label: 'Timeframe',
  type: 'select',
  options: [
    { value: 'chart', label: 'Chart' },
    { value: '4h', label: '4h' },
    { value: '1D', label: '1D' },
    { value: '1W', label: '1W' },
    { value: '1M', label: '1M' },
  ],
};

const DIV_FIELD: IndicatorField = {
  key: 'divergences',
  label: 'Divergences',
  type: 'toggle',
  options: [
    { value: 'on', label: 'On' },
    { value: 'off', label: 'Off' },
  ],
};

const SOURCE_FIELD: IndicatorField = {
  key: 'source',
  label: 'Source',
  type: 'select',
  options: [
    { value: 'close', label: 'Close' },
    { value: 'open', label: 'Open' },
    { value: 'high', label: 'High' },
    { value: 'low', label: 'Low' },
    { value: 'hl2', label: 'HL2' },
    { value: 'hlc3', label: 'HLC3' },
    { value: 'ohlc4', label: 'OHLC4' },
  ],
};

const MA_TYPE_FIELD: IndicatorField = {
  key: 'mode',
  label: 'MA type',
  type: 'select',
  options: [
    { value: 'sma', label: 'SMA' },
    { value: 'ema', label: 'EMA' },
    { value: 'wma', label: 'WMA' },
    { value: 'off', label: 'Off' },
  ],
};

const MA_FIELD: IndicatorField = {
  key: 'ma',
  label: 'Moving average',
  type: 'toggle',
  options: [
    { value: 'on', label: 'On' },
    { value: 'off', label: 'Off' },
  ],
};

export const INDICATOR_CATALOG: IndicatorMeta[] = [
  { kind: 'sma', name: 'Simple Moving Average', short: 'SMA', aliases: ['ma', 'sma', 'sma 50', 'sma 100', 'sma 200'], group: 'trend', defaults: { period: 20, source: 'close', tf: 'chart' }, fields: [periodField('Length'), SOURCE_FIELD, TF_FIELD], pane: 'price' },
  { kind: 'ema', name: 'Exponential Moving Average', short: 'EMA', aliases: ['ema', 'ema 9', 'ema 21', 'ema 50', 'ema 200'], group: 'trend', defaults: { period: 20, source: 'close', tf: 'chart' }, fields: [periodField('Length'), SOURCE_FIELD, TF_FIELD], pane: 'price' },
  { kind: 'wma', name: 'Weighted Moving Average', short: 'WMA', aliases: ['wma'], group: 'trend', defaults: { period: 20, source: 'close' }, fields: [periodField('Length'), SOURCE_FIELD], pane: 'price' },
  {
    kind: 'ichimoku',
    name: 'Ichimoku',
    short: 'Ichimoku',
    aliases: ['cloud', 'kumo', 'ichimoku'],
    group: 'trend',
    defaults: { tenkan: 9, kijun: 26, senkou: 52, shift: 26 },
    fields: [
      { key: 'tenkan', label: 'Tenkan', min: 2, max: 200, step: 1 },
      { key: 'kijun', label: 'Kijun', min: 2, max: 200, step: 1 },
      { key: 'senkou', label: 'Senkou B', min: 2, max: 400, step: 1 },
      { key: 'shift', label: 'Displacement', min: 1, max: 200, step: 1 },
    ],
    pane: 'price',
  },
  {
    kind: 'supertrend',
    name: 'Supertrend',
    short: 'Supertrend',
    aliases: ['st', 'supertrend'],
    group: 'trend',
    defaults: { period: 10, multiplier: 3 },
    fields: [periodField('ATR Period'), { key: 'multiplier', label: 'Multiplier', min: 0.5, max: 10, step: 0.1 }],
    pane: 'price',
  },
  {
    kind: 'pivots',
    name: 'Pivot Points',
    short: 'Pivot Points',
    aliases: ['pivot', 'pp', 'pivots', 'fib pivot'],
    group: 'trend',
    defaults: { mode: 'standard' },
    fields: [{ key: 'mode', label: 'Type', type: 'select', options: [
      { value: 'standard', label: 'Standard' },
      { value: 'fib', label: 'Fibonacci' },
    ] }],
    pane: 'price',
  },
  { kind: 'aroon', name: 'Aroon', short: 'Aroon', aliases: ['aroon'], group: 'trend', defaults: { period: 25 }, fields: [periodField()], pane: 'osc' },
  {
    kind: 'adx',
    name: 'ADX/DMI',
    short: 'ADX',
    aliases: ['dmi', 'adx'],
    group: 'trend',
    defaults: { period: 14, highs: 'on', extensions: 'on', histogram: 'on' },
    fields: [
      periodField(),
      { key: 'highs', label: 'ADX', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'extensions', label: '+DI', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'histogram', label: '−DI', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
    ],
    pane: 'osc',
  },
  {
    kind: 'rsi',
    name: 'RSI',
    short: 'RSI',
    aliases: ['rsi'],
    group: 'momentum',
    defaults: {
      period: 14,
      source: 'close',
      mode: 'sma',
      signal: 14,
      fast: 70,
      std: 50,
      slow: 30,
      highs: 'on',
      extensions: 'on',
      histogram: 'on',
      fill: 'on',
      divergences: 'off',
      tf: 'chart',
    },
    fields: [
      periodField('RSI length'),
      SOURCE_FIELD,
      MA_TYPE_FIELD,
      { key: 'signal', label: 'MA length', min: 1, max: 200, step: 1 },
      { key: 'fast', label: 'Overbought', min: 1, max: 100, step: 1 },
      { key: 'std', label: 'Middle', min: 1, max: 100, step: 1 },
      { key: 'slow', label: 'Oversold', min: 1, max: 100, step: 1 },
      { key: 'highs', label: 'Upper line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'extensions', label: 'Middle line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'histogram', label: 'Lower line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'fill', label: 'Background', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      DIV_FIELD,
      TF_FIELD,
    ],
    pane: 'osc',
  },
  {
    kind: 'macd',
    name: 'MACD',
    short: 'MACD',
    aliases: ['macd'],
    group: 'momentum',
    defaults: { fast: 12, slow: 26, signal: 9, divergences: 'off', tf: 'chart' },
    fields: [
      { key: 'fast', label: 'Fast', min: 2, max: 200, step: 1 },
      { key: 'slow', label: 'Slow', min: 3, max: 400, step: 1 },
      { key: 'signal', label: 'Signal', min: 2, max: 200, step: 1 },
      DIV_FIELD,
      TF_FIELD,
      { key: 'highs', label: 'MACD line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'extensions', label: 'Signal line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'histogram', label: 'Histogram', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
    ],
    pane: 'osc',
  },
  {
    kind: 'stoch',
    name: 'Stochastic',
    short: 'Stochastic',
    aliases: ['stoch', 'stochastic'],
    group: 'momentum',
    defaults: { kPeriod: 14, dPeriod: 3, fast: 80, slow: 20, highs: 'on', extensions: 'on' },
    fields: [
      { key: 'kPeriod', label: '%K', min: 2, max: 400, step: 1 },
      { key: 'dPeriod', label: '%D', min: 1, max: 100, step: 1 },
      { key: 'fast', label: 'Overbought', min: 1, max: 100, step: 1 },
      { key: 'slow', label: 'Oversold', min: 1, max: 100, step: 1 },
      { key: 'highs', label: '%K line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'extensions', label: '%D line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
    ],
    pane: 'osc',
  },
  {
    kind: 'bb',
    name: 'Bollinger Bands',
    short: 'Bollinger',
    aliases: ['bb', 'bollinger', 'bands'],
    group: 'volatility',
    defaults: { period: 20, std: 2, highs: 'on', extensions: 'on', histogram: 'on' },
    fields: [
      periodField(),
      { key: 'std', label: 'StdDev', min: 0.5, max: 6, step: 0.1 },
      { key: 'extensions', label: 'Middle line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'highs', label: 'Upper line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      { key: 'histogram', label: 'Lower line', type: 'toggle', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
    ],
    pane: 'price',
  },
  {
    kind: 'stochRsi',
    name: 'Stochastic RSI',
    short: 'StochRSI',
    aliases: ['stochrsi', 'stoch rsi', 'srsi'],
    group: 'momentum',
    defaults: { period: 14, kPeriod: 3, dPeriod: 3 },
    fields: [
      periodField('RSI Period'),
      { key: 'kPeriod', label: '%K', min: 1, max: 100, step: 1 },
      { key: 'dPeriod', label: '%D', min: 1, max: 100, step: 1 },
    ],
    pane: 'osc',
  },
  {
    kind: 'sar',
    name: 'Parabolic SAR',
    short: 'SAR',
    aliases: ['psar', 'parabolic', 'sar'],
    group: 'trend',
    defaults: { start: 0.02, multiplier: 0.02, max: 0.2 },
    fields: [
      { key: 'start', label: 'Start', min: 0.001, max: 1, step: 0.01 },
      { key: 'multiplier', label: 'Increment', min: 0.001, max: 1, step: 0.01 },
      { key: 'max', label: 'Max', min: 0.01, max: 1, step: 0.01 },
    ],
    pane: 'price',
  },
  { kind: 'momentum', name: 'Momentum', short: 'Momentum', aliases: ['momentum', 'mom'], group: 'momentum', defaults: { period: 10 }, fields: [periodField()], pane: 'osc' },
  { kind: 'roc', name: 'Rate of Change', short: 'ROC', aliases: ['roc', 'rate of change'], group: 'momentum', defaults: { period: 12 }, fields: [periodField()], pane: 'osc' },
  { kind: 'willr', name: 'Williams %R', short: '%R', aliases: ['williams', '%r', 'willr', 'wpr'], group: 'momentum', defaults: { period: 14 }, fields: [periodField()], pane: 'osc' },
  { kind: 'cci', name: 'CCI', short: 'CCI', aliases: ['cci', 'commodity'], group: 'momentum', defaults: { period: 20 }, fields: [periodField()], pane: 'osc' },
  {
    kind: 'keltner',
    name: 'Keltner Channels',
    short: 'Keltner',
    aliases: ['keltner', 'kc'],
    group: 'volatility',
    defaults: { period: 20, kPeriod: 10, multiplier: 2 },
    fields: [
      periodField('EMA Period'),
      { key: 'kPeriod', label: 'ATR Period', min: 2, max: 400, step: 1 },
      { key: 'multiplier', label: 'Multiplier', min: 0.5, max: 10, step: 0.1 },
    ],
    pane: 'price',
  },
  { kind: 'donchian', name: 'Donchian Channels', short: 'Donchian', aliases: ['donchian', 'dc'], group: 'volatility', defaults: { period: 20 }, fields: [periodField()], pane: 'price' },
  { kind: 'atr', name: 'ATR', short: 'ATR', aliases: ['atr'], group: 'volatility', defaults: { period: 14 }, fields: [periodField()], pane: 'osc' },
  { kind: 'volume', name: 'Volume', short: 'Volume', aliases: ['volume', 'vol', 'wolumen', 'volume ma'], group: 'volume', defaults: { period: 20, ma: 'on' }, fields: [MA_FIELD, periodField('MA Period')], pane: 'price' },
  { kind: 'cmf', name: 'Chaikin Money Flow', short: 'CMF', aliases: ['cmf', 'chaikin'], group: 'volume', defaults: { period: 20 }, fields: [periodField()], pane: 'osc' },
  { kind: 'mfi', name: 'Money Flow Index', short: 'MFI', aliases: ['mfi', 'money flow'], group: 'volume', defaults: { period: 14 }, fields: [periodField()], pane: 'osc' },
  { kind: 'obv', name: 'On-Balance Volume', short: 'OBV', aliases: ['obv', 'on balance'], group: 'volume', defaults: { ma: 'off', period: 20 }, fields: [MA_FIELD, periodField('MA length')], pane: 'osc' },
  { kind: 'vwap', name: 'VWAP', short: 'VWAP', aliases: ['vwap', 'session vwap', 'vwap bands'], group: 'volume', defaults: { bands: 3, highs: 'on', tf: 'chart' }, fields: [
      { key: 'bands', label: 'Bands (±σ)', min: 0, max: 3, step: 1 },
      { key: 'highs', label: 'Session high/low', type: 'select', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      TF_FIELD,
    ], pane: 'price' },
  { kind: 'vwapAnchor', name: 'Anchored VWAP', short: 'Anchored VWAP', aliases: ['avwap', 'anchored vwap'], group: 'volume', defaults: { source: 'hlc3' }, fields: [SOURCE_FIELD], pane: 'price' },
  {
    kind: 'vpvr',
    name: 'Volume Profile Visible Range',
    short: 'VPVR',
    aliases: ['vpvr', 'volume profile', 'visible range'],
    group: 'volume',
    defaults: { rows: 24 },
    fields: [{ key: 'rows', label: 'Rows', min: 8, max: 100, step: 1 }],
    pane: 'price',
  },
  {
    kind: 'vpfr',
    name: 'Volume Profile Fixed Range',
    short: 'VPFR',
    aliases: ['vpfr', 'fixed range', 'volume profile'],
    group: 'volume',
    defaults: { rows: 24 },
    fields: [{ key: 'rows', label: 'Rows', min: 8, max: 100, step: 1 }],
    pane: 'price',
  },
  { kind: 'autoFib', name: 'Auto Fib Retracement', short: 'Auto Fib', aliases: ['auto fib', 'autofib'], group: 'trend', defaults: { period: 5, extensions: 'off' }, fields: [periodField('Pivot length'), { key: 'extensions', label: 'Extensions', type: 'select', options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }] }], pane: 'price' },
  { kind: 'autoTrend', name: 'Auto Trend', short: 'Auto Trend', aliases: ['auto trend', 'autotrend'], group: 'trend', defaults: { period: 5 }, fields: [periodField('Pivot length')], pane: 'price' },
  {
    kind: 'maOf',
    name: 'Moving Average of Indicator',
    short: 'MA of',
    aliases: ['sma of rsi', 'indicator on indicator', 'ma of'],
    group: 'momentum',
    defaults: { period: 14, source: 'rsi', mode: 'sma' },
    fields: [
      { key: 'source', label: 'Source', type: 'select', options: [
        { value: 'rsi', label: 'RSI' },
        { value: 'macd', label: 'MACD' },
        { value: 'close', label: 'Close' },
        { value: 'cvd', label: 'CVD' },
        { value: 'volume', label: 'Volume' },
        { value: 'vwap', label: 'VWAP' },
      ] },
      { key: 'mode', label: 'Method', type: 'select', options: [{ value: 'sma', label: 'SMA' }, { value: 'ema', label: 'EMA' }] },
      periodField(),
    ],
    pane: 'osc',
  },
  {
    kind: 'cvd',
    name: 'CVD (experimental, approximate from OHLCV)',
    short: 'CVD',
    aliases: ['cvd', 'cumulative volume delta', 'delta', 'experimental'],
    group: 'volume',
    defaults: { reset: 'none' },
    fields: [{
      key: 'reset',
      label: 'Reset',
      type: 'select',
      options: [
        { value: 'none', label: 'None' },
        { value: 'session', label: 'Session' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
      ],
    }],
    pane: 'osc',
  },
  { kind: 'footprint', name: 'Footprint (experimental, approximate from OHLCV)', short: 'Footprint', aliases: ['footprint', 'cluster', 'experimental'], group: 'volume', defaults: { rows: 8 }, fields: [{ key: 'rows', label: 'Rows', min: 4, max: 24, step: 1 }], pane: 'price' },
  { kind: 'chop', name: 'Choppiness Index', short: 'CHOP', aliases: ['chop', 'choppiness', 'ci'], group: 'momentum', defaults: { period: 14 }, fields: [periodField()], pane: 'osc' },
  { kind: 'ribbon', name: 'MA Ribbon', short: 'Ribbon', aliases: ['ribbon', 'ema ribbon', 'ma ribbon'], group: 'trend', defaults: { lengths: '8,13,21,34,55' }, fields: [{ key: 'lengths', label: 'Lengths', type: 'text' }], pane: 'price' },
  {
    kind: 'cumVol',
    name: 'Cumulative Volume',
    short: 'Cum Vol',
    aliases: ['cumulative volume', 'cum vol', 'cumvol', 'wolumen skumulowany', 'volume cumulative'],
    group: 'volume',
    defaults: { reset: 'none', mode: 'sum' },
    fields: [{
      key: 'reset',
      label: 'Reset',
      type: 'select',
      options: [
        { value: 'none', label: 'None' },
        { value: 'session', label: 'Session' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
      ],
    }, {
      key: 'mode',
      label: 'Style',
      type: 'select',
      options: [
        { value: 'sum', label: 'Running columns' },
        { value: 'bars', label: 'Bars and sum' },
      ],
    }],
    pane: 'osc',
  },
  {
    kind: 'swapwickCvd',
    name: 'Swapwick CVD',
    short: 'Swapwick CVD',
    aliases: ['swapwick cvd', 'cumulative volume delta', 'order flow', 'delta'],
    group: 'swapwick',
    defaults: { mode: 'candles', reset: 'auto', source: 'base', ma: 'off', period: 20, histogram: 'off', divergences: 'off' },
    fields: [
      { key: 'mode', label: 'Style', type: 'select', options: [{ value: 'candles', label: 'Candles' }, { value: 'line', label: 'Line' }] },
      { key: 'reset', label: 'Reset', type: 'select', options: [
        { value: 'auto', label: 'Auto' },
        { value: 'session', label: 'Session' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
        { value: 'none', label: 'None' },
      ] },
      { key: 'source', label: 'Unit', type: 'select', options: [{ value: 'base', label: 'Base volume' }, { value: 'quote', label: 'Quote (× close)' }] },
      { key: 'histogram', label: 'Delta bars', type: 'select', options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }] },
      { key: 'ma', label: 'EMA', type: 'select', options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }] },
      periodField('EMA length'),
      { key: 'divergences', label: 'Divergence marks', type: 'select', options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }] },
    ],
    pane: 'osc',
  },
];

/** Named setups. Adding one here is enough for it to show up in search. */
export interface IndicatorPreset {
  id: string;
  kind: IndicatorKind;
  name: string;
  short: string;
  group: IndicatorGroupId;
  params: IndicatorParams;
  color: string;
  /** Shown in search. Keep the source honest when the setup is someone else's. */
  aliases?: string[];
}

/** Length-specific averages are the same indicator with a different length, chosen in its settings. */
export const INDICATOR_PRESETS: IndicatorPreset[] = [];

export const STANDARD_COLOR: Partial<Record<IndicatorKind, string>> = {
  sma: '#f5d76e',
  ema: '#42a5f5',
  wma: '#66bb6a',
  vwap: '#ff7043',
  bb: '#787b86',
  ichimoku: '#26a69a',
  supertrend: '#26a69a',
  rsi: '#ab47bc',
  stoch: '#26a69a',
  atr: '#ffa726',
  adx: '#9c27b0',
  macd: '#26c6da',
  stochRsi: '#7e57c2',
  cci: '#29b6f6',
  sar: '#26a69a',
  keltner: '#26c6da',
  donchian: '#8d6e63',
  obv: '#5c6bc0',
  mfi: '#26a69a',
  willr: '#ec407a',
  roc: '#7e57c2',
  momentum: '#42a5f5',
  cmf: '#26a69a',
  aroon: '#26a69a',
  volume: '#26a69a',
  chop: '#ffca28',
  ribbon: '#42a5f5',
  cumVol: '#26a69a',
};

export const CATALOG_BY_KIND: Record<IndicatorKind, IndicatorMeta> = Object.fromEntries(
  INDICATOR_CATALOG.map((m) => [m.kind, m]),
) as Record<IndicatorKind, IndicatorMeta>;

/** Price-pane overlays (and Volume) stay on the main chart; oscillators use a pane below it. */
export function indicatorPane(item: Pick<IndicatorInstance, 'kind' | 'params'>): 'price' | 'osc' {
  if (item.kind === 'maOf') {
    const src = item.params.source ?? 'rsi';
    return src === 'close' || src === 'vwap' || src === 'volume' ? 'price' : 'osc';
  }
  return CATALOG_BY_KIND[item.kind].pane;
}

function fmtNum(value: number | undefined, fallback: number): string {
  const x = value ?? fallback;
  return Number.isInteger(x) ? String(x) : String(Number(x.toFixed(2)));
}

export function formatIndicatorLabel(item: IndicatorInstance): string {
  const meta = CATALOG_BY_KIND[item.kind];
  const p = { ...meta.defaults, ...item.params };
  const tf = p.tf && p.tf !== 'chart' ? ` ${p.tf}` : '';
  switch (item.kind) {
    case 'sma':
    case 'ema':
    case 'wma':
    case 'atr':
    case 'adx':
    case 'chop':
      return `${meta.short} ${fmtNum(p.period, 0)}${tf}`;
    case 'ribbon':
      return 'MA Ribbon 8 13 21 34 55';
    case 'cumVol':
      return p.reset && p.reset !== 'none' ? `Cum Vol ${p.reset}` : 'Cum Vol';
    case 'rsi': {
      const ma = p.mode && p.mode !== 'off' ? ` ${String(p.mode).toUpperCase()} ${fmtNum(p.signal, 14)}` : '';
      return `RSI ${fmtNum(p.period, 14)}${ma}${tf}`;
    }
    case 'bb':
      return `Bollinger ${fmtNum(p.period, 20)} ${fmtNum(p.std, 2)}`;
    case 'stoch':
      return `Stochastic ${fmtNum(p.kPeriod, 14)} ${fmtNum(p.dPeriod, 3)}`;
    case 'macd':
      return `MACD ${fmtNum(p.fast, 12)} ${fmtNum(p.slow, 26)} ${fmtNum(p.signal, 9)}${tf}`;
    case 'supertrend':
      return `Supertrend ${fmtNum(p.period, 10)} ${fmtNum(p.multiplier, 3)}`;
    case 'stochRsi':
      return `StochRSI ${fmtNum(p.period, 14)} ${fmtNum(p.kPeriod, 3)} ${fmtNum(p.dPeriod, 3)}`;
    case 'cci':
      return `CCI ${fmtNum(p.period, 20)}`;
    case 'sar':
      return `SAR ${fmtNum(p.start, 0.02)} ${fmtNum(p.max, 0.2)}`;
    case 'keltner':
      return `Keltner ${fmtNum(p.period, 20)} ${fmtNum(p.kPeriod, 10)} ${fmtNum(p.multiplier, 2)}`;
    case 'donchian':
      return `Donchian ${fmtNum(p.period, 20)}`;
    case 'obv':
      return 'OBV';
    case 'vwapAnchor':
      return 'Anchored VWAP';
    case 'vpvr':
      return `VPVR ${fmtNum(p.rows, 24)}`;
    case 'vpfr':
      return `VPFR ${fmtNum(p.rows, 24)}`;
    case 'volume':
      return `Volume ${fmtNum(p.period, 20)}`;
    case 'pivots':
      return p.mode === 'fib' ? 'Pivots Fib' : 'Pivots';
    case 'ichimoku':
      return `Ichimoku ${fmtNum(p.tenkan, 9)} ${fmtNum(p.kijun, 26)} ${fmtNum(p.senkou, 52)}`;
    case 'mfi':
      return `MFI ${fmtNum(p.period, 14)}`;
    case 'willr':
      return `%R ${fmtNum(p.period, 14)}`;
    case 'roc':
      return `ROC ${fmtNum(p.period, 12)}`;
    case 'momentum':
      return `Momentum ${fmtNum(p.period, 10)}`;
    case 'cmf':
      return `CMF ${fmtNum(p.period, 20)}`;
    case 'aroon':
      return `Aroon ${fmtNum(p.period, 25)}`;
    case 'vwap':
      return ((p.bands ?? 0) > 0 ? `VWAP ±${fmtNum(p.bands, 3)}` : 'VWAP') + tf;
    case 'autoFib':
      return `Auto Fib ${fmtNum(p.period, 5)}`;
    case 'autoTrend':
      return `Auto Trend ${fmtNum(p.period, 5)}`;
    case 'maOf':
      return `MA of ${p.source ?? 'rsi'} ${fmtNum(p.period, 14)}`;
    case 'cvd':
      return 'CVD · experimental';
    case 'swapwickCvd': {
      const reset = p.reset === 'week' || p.reset === 'month' || p.reset === 'none' || p.reset === 'session' ? p.reset : 'auto';
      const name = reset === 'auto' ? 'Auto' : reset === 'none' ? 'All' : reset[0]!.toUpperCase() + reset.slice(1);
      return `Swapwick CVD (${name})`;
    }
    case 'footprint':
      return `Footprint ${fmtNum(p.rows, 8)} · experimental`;
    default:
      return meta.short;
  }
}

export function matchesIndicatorQuery(meta: IndicatorMeta, query: string): boolean {
  const s = query.trim().toLowerCase();
  if (!s) return true;
  return [meta.name, meta.short, meta.kind, ...meta.aliases].some((v) => v.toLowerCase().includes(s));
}
