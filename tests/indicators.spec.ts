// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';

test('indicators dialog: search RSI, add, change period, hide, remove', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });

  await page.locator('#ind-btn').click();
  await expect(page.locator('#ind-modal')).toBeVisible();
  await page.locator('#ind-search').fill('RSI');
  await expect(page.locator('[data-ind-add="rsi"]:not([data-ind-preset])')).toBeVisible();
  await expect(page.locator('[data-ind-add="sma"]')).toHaveCount(0);
  await page.locator('[data-ind-add="rsi"]:not([data-ind-preset])').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#ind-modal')).toBeHidden();

  await expect(page.locator('.ind-label[data-kind="macd"]').first()).toBeVisible();
  const rsi = page.locator('.ind-label[data-kind="rsi"]').last();
  await expect(rsi).toBeVisible();
  await expect(rsi.locator('.ind-label-text')).toHaveText('RSI 14 SMA 14');
  await expect(page.locator('#app')).toHaveAttribute('data-rsi', 'on');

  await rsi.locator('[data-ind-act="settings"]').click();
  const period = page.locator('.ind-popover input[data-ind-field="period"]');
  await expect(period).toBeVisible();
  await period.fill('21');
  await expect(rsi.locator('.ind-label-text')).toHaveText('RSI 21 SMA 14');

  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('opencharts:indicators:dex:amm:xrpl:rhWTXC2m2gGGA9WozUaoMm6kLAVPb1tcS3');
    return raw ? JSON.parse(raw) : null;
  });
  expect(stored?.v).toBe(2);
  expect(stored?.items?.some((i: { kind: string; params?: { period?: number } }) => i.kind === 'rsi' && i.params?.period === 21)).toBeTruthy();

  await page.keyboard.press('Escape');
  await expect(page.locator('.ind-popover')).toHaveCount(0);
  const edited = page.locator('.ind-label[data-kind="rsi"]').filter({ hasText: 'RSI 21 SMA 14' });
  await edited.locator('[data-ind-act="toggle"]').click();
  await expect(edited).toHaveAttribute('data-visible', 'off');
  await expect(page.locator('.ind-label[data-kind="rsi"]').filter({ hasText: 'RSI 14 SMA 14' })).toHaveAttribute('data-visible', 'on');

  await edited.locator('[data-ind-act="remove"]').click();
  await expect(page.locator('.ind-label[data-kind="rsi"]')).toHaveCount(1);
  await expect(page.locator('.ind-label[data-kind="macd"]').first()).toBeVisible();
});

test('indicator math matches reference fixtures', () => {
  execFileSync('node', ['--experimental-strip-types', '--import', './unit/resolve-ts.mjs', 'scripts/check-indicators.ts'], {
    cwd: process.cwd(),
    stdio: 'inherit',
  });
});

test('indicators persist after reload, favorites and screenshots', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });

  await page.locator('#ind-btn').click();
  await expect(page.locator('#ind-modal')).toBeVisible();
  await expect(page.locator('.ind-group h3').filter({ hasText: 'Trend' })).toBeVisible();
  await expect(page.locator('[data-ind-add="sma"]:not([data-ind-preset])')).toBeVisible();
  await expect(page.locator('[data-ind-add="vpvr"]')).toBeVisible();
  const rsiFav = page.locator('.ind-group:not(:has-text("Favorites")) [data-ind-fav="rsi"]');
  await rsiFav.click();
  await expect(page.locator('[data-ind-fav="rsi"]')).toHaveCount(2);
  await expect(page.locator('[data-ind-fav="rsi"]').first()).toHaveClass(/is-on/);
  await expect(page.locator('.ind-group h3').filter({ hasText: 'Favorites' })).toBeVisible();
  await page.locator('[data-ind-add="sma"]:not([data-ind-preset])').click();
  await page.locator('[data-ind-add="bb"]:not([data-ind-preset])').click();
  await page.locator('[data-ind-add="rsi"]:not([data-ind-preset])').first().click();
  await page.locator('[data-ind-add="macd"]:not([data-ind-preset])').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#ind-modal')).toBeHidden();
  await expect(page.locator('.ind-label[data-kind="sma"]')).toBeVisible();
  await expect(page.locator('.ind-label[data-kind="bb"]')).toBeVisible();
  await expect(page.locator('.ind-label[data-kind="rsi"]').first()).toBeVisible();
  await expect(page.locator('.ind-label[data-kind="macd"]').first()).toBeVisible();

  const rsi = page.locator('.ind-label[data-kind="rsi"]').last();
  await rsi.locator('[data-ind-act="settings"]').click();
  await page.locator('.ind-popover input[data-ind-field="period"]').fill('21');
  await expect(rsi.locator('.ind-label-text')).toHaveText('RSI 21 SMA 14');

  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('opencharts:indicators:dex:amm:xrpl:rhWTXC2m2gGGA9WozUaoMm6kLAVPb1tcS3');
    return raw ? JSON.parse(raw) : null;
  });
  expect(stored?.v).toBe(2);
  expect(stored?.items?.some((i: { kind: string; params?: { period?: number } }) => i.kind === 'rsi' && i.params?.period === 21)).toBeTruthy();

  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('.ind-label[data-kind="rsi"] .ind-label-text').last()).toHaveText('RSI 21 SMA 14');
  await expect(page.locator('.ind-label[data-kind="sma"]')).toBeVisible();
  await expect(page.locator('.ind-label[data-kind="macd"]').first()).toBeVisible();

  await page.locator('#ind-btn').click();
  await expect(page.locator('#ind-modal')).toBeVisible();
  await expect(page.locator('.ind-group h3').filter({ hasText: 'Favorites' })).toBeVisible();
  await expect(page.locator('[data-ind-fav="rsi"]').first()).toHaveClass(/is-on/);
});
