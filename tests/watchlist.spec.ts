// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('watchlist: default Kraken pairs and opening a chart', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#watchlist')).toBeVisible();

  const state = await page.evaluate(() => window.__opencharts.getWatchState());
  const moje = state.lists.find((l) => l.name === 'My list' || l.id === 'moje');
  expect(moje?.items.map((i) => i.sourceId)).toEqual(['dex', 'dex', 'dex', 'dex', 'dex']);
  expect(moje?.items[0]?.pairId).toBe('amm:xrpl:rhWTXC2m2gGGA9WozUaoMm6kLAVPb1tcS3');
  expect(state.lists.some((l) => l.name === 'Crypto' || l.id === 'krypto')).toBeTruthy();

  await expect(page.locator('.watch-row')).toHaveCount(5);
  await expect(page.locator('.watch-row .asset-icon')).toHaveCount(5);
  await expect(page.locator('.watch-row').first().locator('.asset-icon-letter')).toHaveText('X');
  await page.locator('.watch-row', { hasText: 'SOLO' }).click();
  await expect(page.locator('#source')).toHaveValue('dex');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#pair-btn')).toHaveText(/SOLO\/XRP/);

  const before = await page.locator('#chart-wrap').boundingBox();
  expect(before).toBeTruthy();
  await expect(page.locator('#sidebar')).toBeVisible();
  await page.locator('#sidebar-btn').click();
  await expect(page.locator('#sidebar')).toBeHidden();
  const after = await page.locator('#chart-wrap').boundingBox();
  expect(after).toBeTruthy();
  expect(after!.width).toBeGreaterThan(before!.width + 40);

  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#sidebar')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-sidebar', 'off');
});
