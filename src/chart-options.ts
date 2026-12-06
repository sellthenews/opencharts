// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { ColorType, CrosshairMode, LineStyle, TickMarkType } from 'lightweight-charts';
import type { CandlestickSeriesPartialOptions, DeepPartial, ChartOptions, LineWidth, Time } from 'lightweight-charts';
import { backgroundPaint, candlePaint, crosshairPaint, gridPaint, scalePaint } from './chart-look';
import { resolvedTimeZone } from './timezone';
import { cssVar, isLightTheme } from './theme';

export const CHART_FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export function interactionOptions(): DeepPartial<ChartOptions> {
  return {
    kineticScroll: { mouse: false, touch: false },
    handleScroll: {
      mouseWheel: true,
      pressedMouseMove: true,
      horzTouchDrag: true,
      vertTouchDrag: true,
    },
    handleScale: {
      mouseWheel: true,
      pinch: true,
      axisPressedMouseMove: true,
      axisDoubleClickReset: true,
    },
  };
}

export function timeScaleInteraction(borderColor: string): DeepPartial<ChartOptions>['timeScale'] {
  return {
    borderColor,
    borderVisible: false,
    timeVisible: true,
    secondsVisible: false,
    rightOffset: 6,
    barSpacing: 8,
    minBarSpacing: 1.5,
    maxBarSpacing: 32,
    // Zoom (wheel and pinch) keeps the current right edge instead of the bar under the pointer.
    // On the latest bars that edge is this margin, so the last candle stays on screen.
    rightBarStaysOnScroll: true,
    shiftVisibleRangeOnNewBar: true,
    ticksVisible: false,
  };
}

export function crosshairOptions(
  line: string,
  labelBg: string,
  style: LineStyle = LineStyle.Dashed,
  width: LineWidth = 1,
): DeepPartial<ChartOptions>['crosshair'] {
  return {
    mode: CrosshairMode.Magnet,
    vertLine: {
      color: line,
      width,
      style,
      visible: true,
      labelVisible: true,
      labelBackgroundColor: labelBg,
    },
    horzLine: {
      color: line,
      width,
      style,
      visible: true,
      labelVisible: true,
      labelBackgroundColor: labelBg,
    },
  };
}

export function candleSeriesOptions(): CandlestickSeriesPartialOptions {
  const look = candlePaint();
  return {
    upColor: look.upColor,
    downColor: look.downColor,
    borderVisible: look.borderVisible,
    borderUpColor: look.borderUpColor,
    borderDownColor: look.borderDownColor,
    wickUpColor: look.wickUpColor,
    wickDownColor: look.wickDownColor,
    lastValueVisible: true,
    priceLineVisible: true,
    priceLineWidth: 1,
    priceLineColor: look.priceLineColor,
  };
}

export function themeChartOptions(_theme?: boolean): DeepPartial<ChartOptions> {
  const light = isLightTheme();
  const bg = backgroundPaint();
  const grid = gridPaint();
  const scale = scalePaint();
  const cross = crosshairPaint();
  const labelBg = cssVar('--btn', light ? '#4c525e' : '#2a2e39');
  const background =
    bg.type === 'gradient'
      ? { type: ColorType.VerticalGradient, topColor: bg.topColor, bottomColor: bg.bottomColor }
      : { type: ColorType.Solid, color: bg.color };
  return {
    layout: {
      background,
      textColor: scale.textColor,
      fontFamily: CHART_FONT,
      attributionLogo: false,
      panes: { separatorColor: scale.paneColor },
    },
    grid: { vertLines: grid.vertLines, horzLines: grid.horzLines },
    rightPriceScale: { borderColor: scale.borderColor, borderVisible: scale.borderVisible, ticksVisible: false },
    timeScale: { ...timeScaleInteraction(scale.borderColor), borderVisible: scale.borderVisible },
    crosshair: crosshairOptions(cross.color, labelBg, cross.style, cross.width),
  };
}

/** Colors only. Does not reset zoom, bar spacing, or the visible range. */
export function themeChartPaint(): DeepPartial<ChartOptions> {
  const full = themeChartOptions();
  return {
    layout: full.layout,
    grid: full.grid,
    rightPriceScale: full.rightPriceScale,
    crosshair: full.crosshair,
    timeScale: {
      borderColor: full.timeScale?.borderColor,
      borderVisible: full.timeScale?.borderVisible,
      ticksVisible: false,
    },
  };
}

export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform) || /Mac OS|iPhone|iPad/.test(navigator.userAgent);
}

/** Ctrl on Windows/Linux, Command on Apple — temporary magnet override. */
export function isMagnetModifier(ev: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return isApplePlatform() ? ev.metaKey : ev.ctrlKey;
}

export function formatTimeTick(time: Time, tickMarkType: TickMarkType, locale: string): string {
  const sec =
    typeof time === 'number'
      ? time
      : Date.UTC((time as { year: number; month: number; day: number }).year, (time as { year: number; month: number; day: number }).month - 1, (time as { year: number; month: number; day: number }).day) / 1000;
  const d = new Date(sec * 1000);
  const loc = locale || 'en-US';
  const zone = { timeZone: resolvedTimeZone() } as const;
  const clock = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...zone }).formatToParts(d);
  const hour = Number(clock.find((p) => p.type === 'hour')?.value);
  const minute = Number(clock.find((p) => p.type === 'minute')?.value);
  if (tickMarkType === TickMarkType.Year) return new Intl.DateTimeFormat(loc, { year: 'numeric', ...zone }).format(d);
  if (tickMarkType === TickMarkType.Month) return new Intl.DateTimeFormat(loc, { month: 'short', year: 'numeric', ...zone }).format(d);
  if (tickMarkType === TickMarkType.DayOfMonth) return new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', ...zone }).format(d);
  if (tickMarkType === TickMarkType.TimeWithSeconds) {
    return new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', ...zone }).format(d);
  }
  if (hour === 0 && minute === 0) {
    return new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', ...zone }).format(d);
  }
  return new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...zone }).format(d);
}
