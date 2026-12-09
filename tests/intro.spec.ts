// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

const ADDRESS = 'rEo9s1W4u1R5STTB287JxhxffSxDftVkPJ';

test('the chart opens immediately, including a home link, and Support still works', async ({ page }) => {
  await page.goto('/?home=1');
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/show-intro/);
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#pair-btn')).toHaveText(/XRP\/RLUSD/);

  await page.locator('#support-btn').click();
  await expect(page.locator('#support-modal')).toBeVisible();
  await expect(page.locator('#support-address')).toHaveText(ADDRESS);
  await page.locator('#support-close').click();
  await expect(page.locator('#support-modal')).toBeHidden();

  await page.locator('#brand-home').click();
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
});

test('a dex deep link skips the intro and opens the DEX', async ({ page }) => {
  await page.goto('/?dex=xrpl');
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.locator('#dex-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#source')).toHaveValue('dex');
  await expect(page.locator('#dex-panel')).toBeVisible();
});
