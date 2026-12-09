// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOT = path.resolve('screenshots-test/watchlista-sekcje.png');

test('watchlist sections and row order persist after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('.watch-row', { hasText: 'XRP/RLUSD' })).toBeVisible();

  await page.locator('[data-watch-action="list-menu"]').click();
  await page.locator('.watch-menu [data-watch-action="add-section"]').click();
  const section = page.locator('.watch-section').first();
  await expect(section).toBeVisible();
  await expect(section.locator('[data-watch-section-name]')).toHaveText('Section');

  await section.locator('[data-watch-section-name]').dblclick();
  const input = page.locator('.watch-sec-input');
  await expect(input).toBeVisible();
  await input.fill('Majors');
  await input.press('Enter');
  await expect(section.locator('[data-watch-section-name]')).toHaveText('Majors');

  const solo = page.locator('.watch-row', { hasText: 'SOLO/XRP' });
  const dropArea = page.locator('.watch-section').first();
  await solo.dragTo(dropArea.locator('.watch-sec-head'));
  await expect(page.locator('.watch-section .watch-row', { hasText: 'SOLO/XRP' })).toBeVisible();
  await expect(page.locator('.watch-body > .watch-row', { hasText: 'SOLO/XRP' })).toHaveCount(0);

  fs.mkdirSync(path.dirname(SHOT), { recursive: true });
  await page.screenshot({ path: SHOT, fullPage: true });

  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('[data-watch-section-name]')).toHaveText('Majors');
  await expect(page.locator('.watch-section .watch-row', { hasText: 'SOLO/XRP' })).toBeVisible();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('opencharts:watchlists') ?? 'null'));
  expect(stored?.lists?.[0]?.sections?.[0]?.name).toBe('Majors');
  expect(stored?.lists?.[0]?.sections?.[0]?.items?.some((i: { pairId: string }) => String(i.pairId).includes('534F4C4F'))).toBeTruthy();
});
