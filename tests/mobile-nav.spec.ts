// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test.describe('phone bottom nav', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('Chart, Markets, Swap, and PnL work outside the xApp', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
    await expect(page.locator('html')).not.toHaveClass(/xapp/);
    const nav = page.locator('#mobile-nav');
    await expect(nav).toBeVisible();
    await expect(nav.locator('button')).toHaveCount(4);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    expect(scroll).toBeTruthy();

    await nav.locator('[data-mobile-tab="markets"]').click();
    await expect(page.locator('#app')).toHaveClass(/phone-panel/);
    await nav.locator('[data-mobile-tab="chart"]').click();
    await expect(page.locator('#app')).not.toHaveClass(/phone-panel/);
    await nav.locator('[data-mobile-tab="pnl"]').click();
    await expect(page.locator('#wallet-pnl-body')).toBeVisible();
  });
});
