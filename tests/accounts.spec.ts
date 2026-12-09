// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('the app has no account sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#header-account-btn')).toHaveCount(0);
  await expect(page.locator('#account-modal')).toHaveCount(0);
  await expect(page.locator('#settings-account')).toHaveCount(0);
  await expect(page.locator('a[href="/api/auth/github"]')).toHaveCount(0);
  await page.locator('#settings-btn').click();
  await expect(page.locator('#settings-menu')).toBeVisible();
  await expect(page.locator('#settings-privacy')).toBeVisible();
});
