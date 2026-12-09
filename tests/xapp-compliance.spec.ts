// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('xApp is transparent, hides Connect, and shows policies', async ({ page }) => {
  await page.goto('/?xapp=1&xAppStyle=LIGHT');
  await expect(page.locator('html')).toHaveClass(/xapp/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)').toBeTruthy();

  await expect(page.locator('#connect-wallet-btn')).toBeHidden();
  await expect(page.locator('#xapp-legal')).toBeVisible();
  await expect(page.locator('#xapp-legal')).toContainText('not Xaman');
  await expect(page.locator('#xapp-legal a[href="./terms.html"]')).toBeVisible();
  await expect(page.locator('#xapp-legal a[href="./privacy.html"]')).toBeVisible();

  await page.locator('[data-xapp-tab="swap"]').click();
  await expect(page.locator('#xaman-btn')).toBeHidden();

  const wide = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  expect(wide).toBeTruthy();
});

test('xApp stays inside the screen at 360px', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await ctx.newPage();
  await page.goto('/?xapp=1&xAppStyle=MOONLIGHT');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dim');
  await expect(page.locator('#xapp-tabs button').first()).toBeVisible();
  const box = await page.locator('#xapp-tabs button').first().boundingBox();
  expect(box && box.height).toBeGreaterThanOrEqual(40);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth <= 361);
  expect(scroll).toBeTruthy();
  await ctx.close();
});
