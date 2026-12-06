// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { cssVar, isLightTheme } from './theme';

export const CHART_LOOK_KEY = 'opencharts:chart-look';

export type BgMode = 'solid' | 'gradient';
export type LineStyleId = 0 | 1 | 2;
export type LineWidthId = 1 | 2 | 3 | 4;

/** Saved overrides. Missing fields follow the active theme. */
export interface ChartLookPatch {
  bgMode?: BgMode;
  bg?: string;
  bgTop?: string;
  bgBottom?: string;
  vertOn?: boolean;
  vertColor?: string;
  vertOpacity?: number;
  vertStyle?: LineStyleId;
  horzOn?: boolean;
  horzColor?: string;
  horzOpacity?: number;
  horzStyle?: LineStyleId;
  crossColor?: string;
  crossOpacity?: number;
  crossStyle?: LineStyleId;
  crossWidth?: LineWidthId;
  scaleText?: string;
  scaleLine?: string;
  scaleLinesOn?: boolean;
  paneLine?: string;
  bodyUp?: string;
  bodyDown?: string;
  borderOn?: boolean;
  borderUp?: string;
  borderDown?: string;
  wickOn?: boolean;
  wickUp?: string;
  wickDown?: string;
  priceLine?: string;
}

export interface BackgroundPaint {
  type: 'solid' | 'gradient';
  color: string;
  topColor: string;
  bottomColor: string;
}

export interface LinePaint {
  visible: boolean;
  color: string;
  style: LineStyleId;
}

export interface ChartLookView {
  bgMode: BgMode;
  bg: string;
  bgTop: string;
  bgBottom: string;
  vertOn: boolean;
  vertColor: string;
  vertOpacity: number;
  vertStyle: LineStyleId;
  horzOn: boolean;
  horzColor: string;
  horzOpacity: number;
  horzStyle: LineStyleId;
  crossColor: string;
  crossOpacity: number;
  crossStyle: LineStyleId;
  crossWidth: LineWidthId;
  scaleText: string;
  scaleLine: string;
  scaleLinesOn: boolean;
  paneLine: string;
  bodyUp: string;
  bodyDown: string;
  borderOn: boolean;
  borderUp: string;
  borderDown: string;
  wickOn: boolean;
  wickUp: string;
  wickDown: string;
  priceLine: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

let memory: Store | null = null;

export function useChartLookStore(store: Store | null): void {
  memory = store;
}

function bucket(): Store | null {
  if (memory) return memory;
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function hexOf(input: string, fallback: string): string {
  const s = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (!m) return fallback;
  const n = (v: string) => Math.max(0, Math.min(255, Math.round(Number(v)))).toString(16).padStart(2, '0');
  return `#${n(m[1] ?? '0')}${n(m[2] ?? '0')}${n(m[3] ?? '0')}`;
}

function splitColor(input: string, fallbackHex: string): { hex: string; opacity: number } {
  const m = input.trim().match(/rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*([\d.]+))?\s*\)/i);
  const opacity = m && m[1] !== undefined ? Math.round(Math.max(0, Math.min(1, Number(m[1]))) * 100) : 100;
  return { hex: hexOf(input, fallbackHex), opacity };
}

function withOpacity(hex: string, opacity: number): string {
  const pct = Math.max(0, Math.min(100, Math.round(opacity)));
  if (pct >= 100) return hex;
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${pct / 100})`;
}

function themeBits() {
  const light = isLightTheme();
  const bg = cssVar('--chart-bg', light ? '#ffffff' : '#0e1116');
  const text = cssVar('--chart-text', light ? '#131722' : '#b2b5be');
  const grid = cssVar('--chart-grid', light ? 'rgba(19, 23, 34, 0.06)' : 'rgba(255, 255, 255, 0.04)');
  const border = cssVar('--chart-border', light ? '#d1d4dc' : '#2a2e39');
  const cross = light ? 'rgba(19, 23, 34, 0.35)' : 'rgba(209, 212, 220, 0.35)';
  const up = cssVar('--up', '#26a69a');
  const down = cssVar('--down', '#ef5350');
  return { bg, text, grid, border, cross, up, down, priceLine: '#787b86' };
}

function asHex(value: unknown): string | undefined {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : undefined;
}

function asBool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function asOpacity(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : undefined;
}

function asStyle(value: unknown): LineStyleId | undefined {
  return value === 0 || value === 1 || value === 2 ? value : undefined;
}

function asWidth(value: unknown): LineWidthId | undefined {
  return value === 1 || value === 2 || value === 3 || value === 4 ? value : undefined;
}

function sanitize(raw: unknown): ChartLookPatch {
  if (!raw || typeof raw !== 'object') return {};
  const o = raw as Record<string, unknown>;
  const patch: ChartLookPatch = {};
  if (o.bgMode === 'solid' || o.bgMode === 'gradient') patch.bgMode = o.bgMode;
  const hexKeys = ['bg', 'bgTop', 'bgBottom', 'vertColor', 'horzColor', 'crossColor', 'scaleText', 'scaleLine', 'paneLine', 'bodyUp', 'bodyDown', 'borderUp', 'borderDown', 'wickUp', 'wickDown', 'priceLine'] as const;
  for (const key of hexKeys) {
    const hex = asHex(o[key]);
    if (hex) patch[key] = hex;
  }
  const boolKeys = ['vertOn', 'horzOn', 'scaleLinesOn', 'borderOn', 'wickOn'] as const;
  for (const key of boolKeys) {
    const flag = asBool(o[key]);
    if (flag !== undefined) patch[key] = flag;
  }
  const opacityKeys = ['vertOpacity', 'horzOpacity', 'crossOpacity'] as const;
  for (const key of opacityKeys) {
    const n = asOpacity(o[key]);
    if (n !== undefined) patch[key] = n;
  }
  const styleKeys = ['vertStyle', 'horzStyle', 'crossStyle'] as const;
  for (const key of styleKeys) {
    const style = asStyle(o[key]);
    if (style !== undefined) patch[key] = style;
  }
  const width = asWidth(o.crossWidth);
  if (width) patch.crossWidth = width;
  return patch;
}

export function loadChartLook(): ChartLookPatch {
  const store = bucket();
  if (!store) return {};
  try {
    const raw = store.getItem(CHART_LOOK_KEY);
    if (!raw) return {};
    return sanitize(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

export function saveChartLook(patch: ChartLookPatch): ChartLookPatch {
  const next = { ...loadChartLook(), ...sanitize(patch) };
  try {
    bucket()?.setItem(CHART_LOOK_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  return next;
}

export function resetChartLook(): void {
  try {
    bucket()?.removeItem(CHART_LOOK_KEY);
  } catch {
    /* ignore */
  }
}

function lineColor(themeColor: string, hex: string | undefined, opacity: number | undefined, fallbackHex: string): string {
  if (!hex && opacity === undefined) return themeColor;
  const parts = splitColor(themeColor, fallbackHex);
  return withOpacity(hex ?? parts.hex, opacity ?? parts.opacity);
}

export function chartLookView(): ChartLookView {
  const theme = themeBits();
  const patch = loadChartLook();
  const bg = splitColor(theme.bg, '#0e1116');
  const grid = splitColor(theme.grid, '#2a2e39');
  const cross = splitColor(theme.cross, '#d1d4dc');
  const text = splitColor(theme.text, '#b2b5be');
  const border = splitColor(theme.border, '#2a2e39');
  const up = splitColor(theme.up, '#26a69a');
  const down = splitColor(theme.down, '#ef5350');
  const price = splitColor(theme.priceLine, '#787b86');
  const bgHex = patch.bg ?? bg.hex;
  return {
    bgMode: patch.bgMode ?? 'solid',
    bg: bgHex,
    bgTop: patch.bgTop ?? bgHex,
    bgBottom: patch.bgBottom ?? bgHex,
    vertOn: patch.vertOn ?? true,
    vertColor: patch.vertColor ?? grid.hex,
    vertOpacity: patch.vertOpacity ?? grid.opacity,
    vertStyle: patch.vertStyle ?? 0,
    horzOn: patch.horzOn ?? true,
    horzColor: patch.horzColor ?? grid.hex,
    horzOpacity: patch.horzOpacity ?? grid.opacity,
    horzStyle: patch.horzStyle ?? 0,
    crossColor: patch.crossColor ?? cross.hex,
    crossOpacity: patch.crossOpacity ?? cross.opacity,
    crossStyle: patch.crossStyle ?? 2,
    crossWidth: patch.crossWidth ?? 1,
    scaleText: patch.scaleText ?? text.hex,
    scaleLine: patch.scaleLine ?? border.hex,
    scaleLinesOn: patch.scaleLinesOn ?? false,
    paneLine: patch.paneLine ?? border.hex,
    bodyUp: patch.bodyUp ?? up.hex,
    bodyDown: patch.bodyDown ?? down.hex,
    borderOn: patch.borderOn ?? false,
    borderUp: patch.borderUp ?? (patch.bodyUp ?? up.hex),
    borderDown: patch.borderDown ?? (patch.bodyDown ?? down.hex),
    wickOn: patch.wickOn ?? true,
    wickUp: patch.wickUp ?? (patch.bodyUp ?? up.hex),
    wickDown: patch.wickDown ?? (patch.bodyDown ?? down.hex),
    priceLine: patch.priceLine ?? price.hex,
  };
}

export function backgroundPaint(): BackgroundPaint {
  const theme = themeBits();
  const patch = loadChartLook();
  const view = chartLookView();
  const solid = patch.bg ?? theme.bg;
  return {
    type: view.bgMode,
    color: view.bgMode === 'solid' ? solid : view.bg,
    topColor: patch.bgTop ?? view.bgTop,
    bottomColor: patch.bgBottom ?? view.bgBottom,
  };
}

export function gridPaint(): { vertLines: LinePaint; horzLines: LinePaint } {
  const theme = themeBits();
  const patch = loadChartLook();
  const view = chartLookView();
  return {
    vertLines: {
      visible: view.vertOn,
      color: lineColor(theme.grid, patch.vertColor, patch.vertOpacity, '#2a2e39'),
      style: view.vertStyle,
    },
    horzLines: {
      visible: view.horzOn,
      color: lineColor(theme.grid, patch.horzColor, patch.horzOpacity, '#2a2e39'),
      style: view.horzStyle,
    },
  };
}

export function crosshairPaint(): { color: string; style: LineStyleId; width: LineWidthId } {
  const theme = themeBits();
  const patch = loadChartLook();
  const view = chartLookView();
  return {
    color: lineColor(theme.cross, patch.crossColor, patch.crossOpacity, '#d1d4dc'),
    style: view.crossStyle,
    width: view.crossWidth,
  };
}

export function scalePaint(): { textColor: string; borderColor: string; borderVisible: boolean; paneColor: string } {
  const theme = themeBits();
  const patch = loadChartLook();
  const view = chartLookView();
  return {
    textColor: patch.scaleText ?? theme.text,
    borderColor: patch.scaleLine ?? theme.border,
    borderVisible: view.scaleLinesOn,
    paneColor: patch.paneLine ?? theme.border,
  };
}

export function candlePaint(): {
  upColor: string;
  downColor: string;
  borderVisible: boolean;
  borderUpColor: string;
  borderDownColor: string;
  wickUpColor: string;
  wickDownColor: string;
  priceLineColor: string;
} {
  const theme = themeBits();
  const patch = loadChartLook();
  const view = chartLookView();
  const up = patch.bodyUp ?? theme.up;
  const down = patch.bodyDown ?? theme.down;
  return {
    upColor: up,
    downColor: down,
    borderVisible: view.borderOn,
    borderUpColor: patch.borderUp ?? up,
    borderDownColor: patch.borderDown ?? down,
    wickUpColor: view.wickOn ? (patch.wickUp ?? up) : 'transparent',
    wickDownColor: view.wickOn ? (patch.wickDown ?? down) : 'transparent',
    priceLineColor: patch.priceLine ?? theme.priceLine,
  };
}
