// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('changing the symbol refits the price scale and the time window', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });

  await page.evaluate(() => window.__opencharts.applySelection('dex', 'book:xahau:XAH:EVR.rEvernodee8dJLaFsujS6q1EiXvZYmHXr8'));
  await expect(page.locator('#pair-btn')).toHaveAttribute('data-pair-label', /XAH\/EVR/i);
  await expect.poll(async () => page.evaluate(() => window.__opencharts.getCandles().at(-1)?.close ?? 0), { timeout: 45_000 }).toBeGreaterThan(0);

  const btc = await page.evaluate(() => {
    const candles = window.__opencharts.getCandles();
    const last = candles.at(-1);
    return {
      close: last?.close ?? 0,
      range: window.__opencharts.getPriceRange(),
      logical: window.__opencharts.getVisibleLogicalRange(),
      n: candles.length,
    };
  });
  expect(btc.n).toBeGreaterThan(2);
  expect(btc.close).toBeGreaterThan(0);
  expect(btc.range).toBeTruthy();
  expect(btc.close).toBeGreaterThan(btc.range!.from * 0.5);
  expect(btc.close).toBeLessThan(btc.range!.to * 1.5);
  expect(btc.logical!.from).toBeLessThan(btc.n);
  expect(btc.logical!.to).toBeGreaterThan(0);

  await page.evaluate(() => window.__opencharts.applySelection('dex', 'amm:xrpl:rhWTXC2m2gGGA9WozUaoMm6kLAVPb1tcS3'));
  await expect(page.locator('#pair')).toHaveValue('amm:xrpl:rhWTXC2m2gGGA9WozUaoMm6kLAVPb1tcS3');
  await expect.poll(async () => page.evaluate(() => window.__opencharts.getCandles().at(-1)?.close ?? 999), { timeout: 45_000 }).toBeLessThan(10);
  const xrp = await page.evaluate(() => {
    const candles = window.__opencharts.getCandles();
    const last = candles.at(-1);
    return {
      close: last?.close ?? 0,
      range: window.__opencharts.getPriceRange(),
      logical: window.__opencharts.getVisibleLogicalRange(),
      n: candles.length,
    };
  });
  expect(xrp.n).toBeGreaterThan(10);
  expect(xrp.close).toBeGreaterThan(0);
  expect(xrp.close).toBeLessThan(100);
  expect(xrp.range).toBeTruthy();
  expect(xrp.close).toBeGreaterThan(xrp.range!.from);
  expect(xrp.close).toBeLessThan(xrp.range!.to);
  expect(xrp.logical!.from).toBeGreaterThan(-5);
  expect(xrp.logical!.to).toBeLessThan(xrp.n + 40);
});
