// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test, type Page } from '@playwright/test';

async function edge(page: Page): Promise<{ rightGap: number; to: number; spacing: number; lastIndex: number }> {
  return page.evaluate(() => {
    const api = window.__opencharts;
    const candles = api.getCandles();
    const last = candles[candles.length - 1]!;
    const plot = document.querySelector<HTMLCanvasElement>('#chart canvas')!;
    const rect = plot.getBoundingClientRect();
    const pt = api.timePriceToPage(last.time, last.close);
    const range = api.getVisibleLogicalRange();
    if (!pt || !range) throw new Error('chart is not ready');
    return {
      rightGap: rect.right - pt.x,
      to: range.to,
      spacing: api.getBarSpacing(),
      lastIndex: candles.length - 1,
    };
  });
}

test('wheel, axis and pinch keep the latest candle on the right edge', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  const before = await edge(page);
  expect(before.rightGap).toBeGreaterThan(12);
  expect(before.rightGap).toBeLessThan(120);

  const plot = page.locator('#chart canvas').first();
  const box = (await plot.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + box.height * 0.4);
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -100);
  const zoomedIn = await edge(page);
  expect(zoomedIn.spacing).toBeGreaterThan(before.spacing);
  expect(zoomedIn.rightGap).toBeGreaterThan(12);
  expect(zoomedIn.rightGap).toBeLessThan(box.width * 0.45);
  expect(zoomedIn.to).toBeGreaterThan(zoomedIn.lastIndex);
  expect(zoomedIn.to).toBeLessThan(zoomedIn.lastIndex + 30);

  for (let i = 0; i < 14; i++) await page.mouse.wheel(0, 100);
  const zoomedOut = await edge(page);
  expect(zoomedOut.spacing).toBeLessThan(zoomedIn.spacing);
  expect(zoomedOut.rightGap).toBeGreaterThan(8);
  expect(zoomedOut.rightGap).toBeLessThan(160);
  expect(zoomedOut.to).toBeGreaterThan(zoomedOut.lastIndex);
  expect(zoomedOut.to).toBeLessThan(zoomedOut.lastIndex + 30);

  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5 + 280, box.y + box.height * 0.5, { steps: 8 });
  await page.mouse.up();
  const history = await edge(page);
  expect(history.to).toBeLessThan(before.to - 5);

  await page.mouse.wheel(0, -100);
  const historyZoom = await edge(page);
  expect(historyZoom.to).toBeLessThan(history.lastIndex);

  await page.locator('#scale-btns [data-scale="auto"]').click();
  await page.waitForTimeout(500);
  const back = await edge(page);
  expect(back.rightGap).toBeGreaterThan(12);
  expect(back.rightGap).toBeLessThan(140);
  expect(back.to).toBeGreaterThan(back.lastIndex);

  const axisBox = await page.evaluate(() => {
    const axis = [...document.querySelectorAll<HTMLCanvasElement>('#chart canvas')].find((canvas) => {
      const rect = canvas.getBoundingClientRect();
      return rect.height > 0 && rect.height < 48 && rect.width > 200;
    });
    if (!axis) throw new Error('time axis not found');
    const rect = axis.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
  await page.mouse.move(axisBox.x + axisBox.width * 0.4, axisBox.y + axisBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(axisBox.x + 40, axisBox.y + axisBox.height / 2, { steps: 8 });
  await page.mouse.up();
  const stretched = await edge(page);
  expect(stretched.spacing).not.toBeCloseTo(back.spacing, 1);
  expect(stretched.rightGap).toBeGreaterThan(8);
  expect(stretched.rightGap).toBeLessThan(box.width * 0.45);
  expect(stretched.to).toBeGreaterThan(stretched.lastIndex);
  expect(stretched.to).toBeLessThan(stretched.lastIndex + 30);
});

test('pinch on a phone keeps the latest candle on the right edge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  const before = await edge(page);
  expect(before.rightGap).toBeGreaterThan(8);

  const plot = (await page.locator('#chart canvas').first().boundingBox())!;
  const cx = plot.x + plot.width * 0.45;
  const cy = plot.y + plot.height * 0.45;
  const client = await page.context().newCDPSession(page);
  const fingers = (spread: number) => [
    { x: cx - spread, y: cy, id: 1, radiusX: 1, radiusY: 1, force: 1 },
    { x: cx + spread, y: cy, id: 2, radiusX: 1, radiusY: 1, force: 1 },
  ];
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(120) });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const after = await edge(page);
  expect(after.spacing).toBeGreaterThan(before.spacing);
  expect(after.rightGap).toBeGreaterThan(6);
  expect(after.rightGap).toBeLessThan(220);
  expect(after.to).toBeGreaterThan(after.lastIndex);
  expect(after.to).toBeLessThan(after.lastIndex + 40);
});
