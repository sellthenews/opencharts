// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('markets tabs filter XRPL, RWA, and Xahau and a row opens the chart', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('.watch-row')).toHaveCount(5);
  await expect(page.locator('.watch-row').first().locator('.mkt-badge').first()).toHaveText('AMM');

  await page.locator('[data-market-tab="rwa"]').click();
  await expect(page.locator('.watch-row')).toHaveCount(1);
  await expect(page.locator('.watch-row')).toContainText('RLUSD');
  await expect(page.locator('.mkt-badge.is-rwa')).toHaveText('RWA');
  await expect(page.locator('.mkt-more')).toHaveText('More verified RWA coming');

  await page.locator('[data-market-tab="xahau"]').click();
  await expect(page.locator('.mkt-badge.is-xahau').first()).toHaveText('XAHAU');
  await page.locator('.watch-row').first().click();
  await expect(page.locator('#pair-btn')).toHaveText(/XAH\/EVR/);

  await page.locator('[data-market-tab="xrpl"]').click();
  const row = page.locator('.watch-row').first();
  await expect(row).toBeVisible();
  const sym = ((await row.locator('.watch-sym').innerText()) || '').split(/\s+/)[0] ?? '';
  await row.click();
  const ticker = sym.split('/')[0] ?? '';
  await expect(page.locator('#pair-btn')).toHaveText(new RegExp(ticker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
});
