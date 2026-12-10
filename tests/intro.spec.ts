// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('the chart opens immediately, including a home link', async ({ page }) => {
  await page.goto('/?home=1');
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/show-intro/);
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#pair-btn')).toHaveAttribute('data-pair-label', /XRP\/RLUSD/);
  await expect(page.locator('#support-btn')).toHaveCount(0);
  await expect(page.locator('#support-meter')).toHaveCount(0);

  await page.locator('#brand-home').click();
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
});

test('a dex deep link skips the intro and opens the DEX', async ({ page }) => {
  await page.goto('/?dex=xrpl');
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.locator('#dex-btn')).toHaveCount(0);
  await expect(page.locator('#dex-panel')).toBeVisible();
  await expect(page.locator('#source')).toHaveValue('dex');
  await expect(page.locator('#dex-panel')).toBeVisible();
});
