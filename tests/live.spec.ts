// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('ledger charts stay on a delayed badge and do not open a CEX socket', async ({ page }) => {
  const banned: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (/kraken|binance|coinbase|bitstamp|yahoo|coingecko|geckoterminal|finnhub|stooq/i.test(url)) banned.push(url);
  });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#source')).toHaveValue('dex');
  await page.locator('#settings-btn').click();
  await expect(page.locator('#live-status')).toBeVisible();
  await expect(page.locator('#live-status')).toHaveAttribute('data-live', 'delayed');
  expect(banned).toEqual([]);
});
