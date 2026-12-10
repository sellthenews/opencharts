// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import type { IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';
import type { DrawingLayer } from './drawings';
import type { Tool } from './drawings-types';

const READS: Record<string, () => unknown> = {
  getDrawings: () => [],
  getSelected: () => null,
  getSelectedId: () => null,
  getTool: () => 'cursor' satisfies Tool,
  getDrivenCrosshair: () => null,
  getAbcdScreen: () => null,
  areAllLocked: () => false,
  isHidden: () => false,
  exportJson: () => '[]',
  deleteSelected: () => false,
  toggleExtendRight: () => false,
  handlePage: () => null,
  priceToCoordinate: () => null,
  getDefaultStyle: () => ({ color: '#5b9cf6', width: 1, lineStyle: 'solid' as const }),
};

/** Drawing tools load after the chart script so the first price does not wait on them. */
export function createLazyDrawings(
  chart: IChartApi,
  series: ISeriesApi<SeriesType>,
  canvas: HTMLCanvasElement,
  wrap: HTMLElement,
): DrawingLayer {
  let real: DrawingLayer | null = null;
  const queue: Array<(layer: DrawingLayer) => void> = [];
  void import('./drawings').then(({ DrawingLayer: Layer }) => {
    real = new Layer(chart, series, canvas, wrap);
    const jobs = queue.splice(0);
    for (const job of jobs) job(real);
  });
  return new Proxy({} as DrawingLayer, {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      if (real) {
        const value = (real as unknown as Record<string, unknown>)[prop];
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(real) : value;
      }
      if (READS[prop]) return READS[prop];
      return (...args: unknown[]) => {
        const fallback = READS[prop]?.();
        queue.push((layer) => {
          const fn = (layer as unknown as Record<string, unknown>)[prop];
          if (typeof fn === 'function') (fn as (...a: unknown[]) => unknown).apply(layer, args);
        });
        return fallback;
      };
    },
  });
}
