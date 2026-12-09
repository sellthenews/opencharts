// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test, type Page } from '@playwright/test';

async function openSettings(page: Page): Promise<void> {
  const menu = page.locator('#settings-menu');
  const btn = page.locator('#settings-btn');
  if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click();
  await expect(menu).toBeVisible();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
}

test('settings opens on a desktop and a phone and the theme changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });

  await openSettings(page);
  const desk = await page.locator('#settings-menu').boundingBox();
  expect(desk && desk.height).toBeGreaterThan(200);
  await page.locator('#theme-toggle').click();
  await page.locator('#theme-btns [data-theme="terminal"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'terminal');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('opencharts:theme'))).toBe('terminal');

  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page);
  const phone = await page.locator('#settings-menu').boundingBox();
  expect(phone && phone.height).toBeGreaterThan(400);
  await page.locator('#theme-toggle').click();
  await page.locator('#theme-btns [data-theme="glass"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'glass');
});
