// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

export interface OhlcBar {
  open: number;
  high: number;
  low: number;
  close: number;
}

/** Decimal places so a tiny price keeps several significant digits (0.00000612, not 0.000006). */
export function priceDecimals(value: number): number {
  const abs = Math.abs(value);
  if (!Number.isFinite(abs) || abs === 0) return 6;
  if (abs >= 1000) return 2;
  if (abs >= 1) return 4;
  const exp = Math.floor(Math.log10(abs));
  return Math.min(12, Math.max(4, -exp + 4));
}

export function formatOhlcPrice(value: number): string {
  const digits = priceDecimals(value);
  return value.toLocaleString('en-US', { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits });
}

export function ohlcLegendHtml(bar: OhlcBar, prevClose: number | null): string {
  const change = prevClose && prevClose !== 0 ? ((bar.close - prevClose) / prevClose) * 100 : null;
  const dir = change === null ? (bar.close >= bar.open ? 'up' : 'down') : change >= 0 ? 'up' : 'down';
  const chg =
    change === null
      ? ''
      : `<span class="ohlc-chg">${change >= 0 ? '+' : ''}${change.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%</span>`;
  const item = (label: string, value: number, cls = '') =>
    `<span class="ohlc-item${cls ? ` ${cls}` : ''}"><em>${label}</em> ${formatOhlcPrice(value)}</span>`;
  return `<div class="ohlc-row" data-dir="${dir}">${item('O', bar.open)}${item('H', bar.high)}${item('L', bar.low)}${item('C', bar.close, 'ohlc-c')}${chg}</div>`;
}
