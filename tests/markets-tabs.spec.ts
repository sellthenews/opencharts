// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('the token list has no markets tabs, and a star pins without opening the chart', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('[data-market-tab]')).toHaveCount(0);
  await expect(page.locator('#side-tab-watch')).toHaveCount(0);
  await expect(page.locator('.watch-head')).toHaveCount(0);
  const star = page.locator('.watch-star').first();
  await expect(star).toBeVisible({ timeout: 20_000 });
  const before = await page.locator('#pair-btn').getAttribute('data-pair-label');
  await star.click();
  await expect(page.locator('#pair-btn')).toHaveAttribute('data-pair-label', before ?? '');
  await expect(page.locator('.watch-dir-label').first()).toHaveText(/Starred|Oznaczone/i);
  await expect(star).toHaveAttribute('aria-pressed', 'true');
});
