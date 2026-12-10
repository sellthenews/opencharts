// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('the app uses one navy theme and drops a saved older theme', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('opencharts:theme', 'glass');
  });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#theme-btns')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'swapwick');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('opencharts:theme'))).toBe('swapwick');
  const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  expect(bg).toBe('#0b0f17');
  const up = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--up').trim());
  expect(up).toBe('#2dd4bf');
});
