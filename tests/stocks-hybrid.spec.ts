// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('stock and Yahoo search is not offered', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await page.locator('#pair-btn').click();
  await page.locator('#sym-search').fill('AAPL');
  await expect(page.locator('#sym-results .sym-row', { hasText: /AAPL/i })).toHaveCount(0);
});
