// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('the stocks tab and CEX source options are gone', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await page.locator('#pair-btn').click();
  await expect(page.locator('#sym-modal')).toBeVisible();
  await expect(page.locator('[data-sym-cat="stocks"]')).toHaveCount(0);
  await expect(page.locator('[data-sym-cat="xrpl"]')).toBeVisible();
  await expect(page.locator('[data-sym-cat="xahau"]')).toBeVisible();
  const options = await page.locator('#source option').allTextContents();
  expect(options.join(' ').toLowerCase()).not.toMatch(/kraken|binance|coinbase|bitstamp|yahoo/);
});
