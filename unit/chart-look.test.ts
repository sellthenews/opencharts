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
  assert.equal(bg.color, '#0b0f17');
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
  assert.equal(candles.wickUpColor, '#2dd4bf');
  assert.equal(candles.upColor, '#2dd4bf');
});

test('a saved chart look is discarded so colors stay on the theme', () => {
  const store = memoryStore();
  useChartLookStore(store);
  store.setItem('opencharts:chart-look', JSON.stringify({ bgMode: 'gradient', bgTop: '#112233', bodyUp: '#00ff00' }));
  saveChartLook({
    bgMode: 'gradient',
    bgTop: '#112233',
    bgBottom: '#445566',
    vertOn: false,
    bodyUp: '#00ff00',
    bodyDown: '#ff0000',
  });
  assert.equal(store.getItem('opencharts:chart-look'), null);
  const bg = backgroundPaint();
  assert.equal(bg.type, 'solid');
  assert.equal(bg.color, '#0b0f17');
  assert.equal(candlePaint().upColor, '#2dd4bf');
  assert.equal(gridPaint().vertLines.visible, true);
  assert.equal(chartLookView().crossWidth, 1);
});

test('broken saved colors are dropped and the theme remains', () => {
  useChartLookStore(memoryStore());
  saveChartLook({ bg: '#aabbcc', vertStyle: 2 });
  saveChartLook({ bg: 'red' as unknown as string, vertStyle: 9 as unknown as 0, crossWidth: 8 as unknown as 1 });
  assert.equal(backgroundPaint().color, '#0b0f17');
  assert.equal(gridPaint().vertLines.style, 0);
  assert.equal(crosshairPaint().width, 1);
  resetChartLook();
  assert.equal(backgroundPaint().color, '#0b0f17');
});
