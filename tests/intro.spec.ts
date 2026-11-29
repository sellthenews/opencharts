// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

const ADDRESS = 'rEo9s1W4u1R5STTB287JxhxffSxDftVkPJ';

test('the intro is part of the page, then Open app and Support use the existing chart', async ({ page }) => {
  await page.goto('/?home=1');
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#intro-title')).toContainText('See the price');
  await expect(page.locator('#intro')).toContainText('TradingView');
  await expect(page.locator('#intro')).toContainText('Completely free');
  await expect(page.locator('html')).toHaveClass(/show-intro/);

  await page.locator('#intro-lang-btn').click();
  await page.locator('#intro-lang-menu [data-lang="pl"]').click();
  await expect(page.locator('#intro-title')).toContainText('Zobacz cenę');
  await expect(page.locator('#intro-support-hero')).toHaveText('Wesprzyj projekt');

  await page.locator('#intro-support-hero').click();
  await expect(page.locator('#support-modal')).toBeVisible();
  await expect(page.locator('#support-address')).toHaveText(ADDRESS);
  await page.locator('#support-close').click();
  await expect(page.locator('#support-modal')).toBeHidden();
  await expect(page.locator('#intro')).toBeVisible();

  await page.locator('#intro-open-hero').click();
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page).toHaveURL(/#app$/);
  await expect(page.locator('#dex-btn')).toContainText('Swap');
  await expect(page.locator('#chart')).toBeVisible();

  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#intro')).toBeHidden();

  await page.locator('#brand-home').click();
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page).toHaveURL(/#home$/);
});

test('a dex deep link skips the intro and opens the DEX', async ({ page }) => {
  await page.goto('/?dex=xrpl');
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.locator('#dex-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#source')).toHaveValue('dex');
  await expect(page.locator('#dex-panel')).toBeVisible();
});
