// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backgroundPaint,
  candlePaint,
  chartLookView,
  crosshairPaint,
  gridPaint,
  resetChartLook,
  saveChartLook,
  scalePaint,
  useChartLookStore,
} from '../src/chart-look.ts';

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

test('chart look follows the theme until a field is changed', () => {
  useChartLookStore(memoryStore());
  resetChartLook();
  const bg = backgroundPaint();
  assert.equal(bg.type, 'solid');
  assert.equal(bg.color, '#0e1116');
  const grid = gridPaint();
  assert.equal(grid.vertLines.visible, true);
  assert.equal(grid.vertLines.color, 'rgba(255, 255, 255, 0.04)');
  assert.equal(grid.horzLines.style, 0);
  const cross = crosshairPaint();
  assert.equal(cross.color, 'rgba(209, 212, 220, 0.35)');
  assert.equal(cross.style, 2);
  assert.equal(cross.width, 1);
  const scale = scalePaint();
  assert.equal(scale.borderVisible, false);
  const candles = candlePaint();
  assert.equal(candles.borderVisible, false);
  assert.equal(candles.wickUpColor, '#26a69a');
  assert.equal(candles.upColor, '#26a69a');
});

test('chart look saves background, grid, crosshair and candle lines', () => {
  useChartLookStore(memoryStore());
  resetChartLook();
  saveChartLook({
    bgMode: 'gradient',
    bgTop: '#112233',
    bgBottom: '#445566',
    vertOn: false,
    horzColor: '#ff8800',
    horzOpacity: 80,
    horzStyle: 1,
    crossColor: '#00aaff',
    crossOpacity: 100,
    crossStyle: 0,
    crossWidth: 3,
    scaleLinesOn: true,
    scaleLine: '#abcdef',
    borderOn: true,
    wickOn: false,
    bodyUp: '#00ff00',
    bodyDown: '#ff0000',
    priceLine: '#123456',
  });
  const bg = backgroundPaint();
  assert.equal(bg.type, 'gradient');
  assert.equal(bg.topColor, '#112233');
  assert.equal(bg.bottomColor, '#445566');
  const grid = gridPaint();
  assert.equal(grid.vertLines.visible, false);
  assert.equal(grid.horzLines.visible, true);
  assert.equal(grid.horzLines.style, 1);
  assert.equal(grid.horzLines.color, 'rgba(255, 136, 0, 0.8)');
  const cross = crosshairPaint();
  assert.equal(cross.color, '#00aaff');
  assert.equal(cross.style, 0);
  assert.equal(cross.width, 3);
  assert.equal(scalePaint().borderVisible, true);
  assert.equal(scalePaint().borderColor, '#abcdef');
  const candles = candlePaint();
  assert.equal(candles.upColor, '#00ff00');
  assert.equal(candles.downColor, '#ff0000');
  assert.equal(candles.borderVisible, true);
  assert.equal(candles.wickUpColor, 'transparent');
  assert.equal(candles.wickDownColor, 'transparent');
  assert.equal(candles.priceLineColor, '#123456');
  const view = chartLookView();
  assert.equal(view.horzOpacity, 80);
  assert.equal(view.crossWidth, 3);
});

test('chart look ignores broken values and reset restores the theme', () => {
  useChartLookStore(memoryStore());
  saveChartLook({ bg: '#aabbcc', vertStyle: 2 });
  saveChartLook({ bg: 'red' as unknown as string, vertStyle: 9 as unknown as 0, crossWidth: 8 as unknown as 1 });
  assert.equal(backgroundPaint().color, '#aabbcc');
  assert.equal(gridPaint().vertLines.style, 2);
  assert.equal(crosshairPaint().width, 1);
  resetChartLook();
  assert.equal(backgroundPaint().color, '#0e1116');
  assert.equal(gridPaint().vertLines.style, 0);
});
