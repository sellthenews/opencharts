// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('Yahoo is not a chart source', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#source option[value="yahoo"]')).toHaveCount(0);
  await page.locator('#pair-btn').click();
  await expect(page.locator('[data-sym-cat="stocks"]')).toHaveCount(0);
});
