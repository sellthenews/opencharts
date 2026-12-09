// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('header badge, slash search, and a node dot', async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 900 });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('.terminal-badge')).toHaveText('XRPL • Xahau • RWA Terminal');
  const dot = page.locator('.node-dot');
  await expect(dot).toBeVisible();
  const color = await dot.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(color).not.toBe('rgba(0, 0, 0, 0)');

  await page.keyboard.press('/');
  await expect(page.locator('#sym-modal')).toBeVisible();
  await expect(page.locator('#sym-search')).toBeFocused();
});
