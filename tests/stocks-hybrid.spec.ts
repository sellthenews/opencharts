// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('listed stocks load daily and intraday bars, and a new symbol stays in view', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });

  await page.locator('#pair-btn').click();
  await page.locator('[data-sym-cat="stocks"]').click();
  await expect(page.locator('#sym-sector')).toBeVisible();
  await page.locator('#sym-source').selectOption('sp500');
  await page.locator('#sym-sector').selectOption('Technology');
  await page.locator('#sym-search').fill('AAPL');
  const row = page.locator('#sym-results .sym-row', { hasText: 'Apple' }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(row.locator('.sym-sector')).toHaveText('Technology');
  await expect(row.locator('.sym-ex-name')).toHaveText('S&P 500');
  await row.click();

  await expect(page.locator('#pair')).toHaveValue('AAPL');
  await expect.poll(async () => page.evaluate(() => window.__opencharts.getCandles().at(-1)?.close ?? 0), { timeout: 45_000 }).toBeGreaterThan(50);
  await expect(page.locator('#status')).not.toHaveClass(/is-error/);

  async function bars() {
    return page.evaluate(() => {
      const candles = window.__opencharts.getCandles();
      const last = candles.at(-1);
      const range = window.__opencharts.getPriceRange();
      const logical = window.__opencharts.getVisibleLogicalRange();
      return {
        n: candles.length,
        close: last?.close ?? 0,
        from: range?.from ?? 0,
        to: range?.to ?? 0,
        logicalFrom: logical?.from ?? 0,
        logicalTo: logical?.to ?? 0,
      };
    });
  }

  async function pickInterval(id: string): Promise<void> {
    await page.evaluate((interval) => {
      document.querySelector(`#interval-strip [data-interval="${interval}"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, id);
  }

  await pickInterval('1D');
  await expect.poll(async () => (await bars()).n, { timeout: 45_000 }).toBeGreaterThan(200);
  const daily = await bars();
  expect(daily.close).toBeGreaterThan(daily.from);
  expect(daily.close).toBeLessThan(daily.to);
  expect(daily.logicalFrom).toBeLessThan(daily.n);
  expect(daily.logicalTo).toBeGreaterThan(0);

  await pickInterval('1W');
  await expect.poll(async () => (await bars()).n, { timeout: 45_000 }).toBeLessThan(daily.n);
  const weekly = await bars();
  expect(weekly.n).toBeGreaterThan(40);
  expect(weekly.close).toBeGreaterThan(weekly.from);
  expect(weekly.close).toBeLessThan(weekly.to);

  await pickInterval('1h');
  await expect(page.locator('#status')).not.toHaveClass(/is-error/, { timeout: 45_000 });
  await expect.poll(async () => (await bars()).n, { timeout: 45_000 }).toBeGreaterThan(10);
  const hour = await bars();
  expect(hour.close).toBeGreaterThan(hour.from);
  expect(hour.close).toBeLessThan(hour.to);

  await page.locator('#pair-btn').click();
  await page.locator('[data-sym-cat="stocks"]').click();
  await page.locator('#sym-sector').selectOption('all');
  await page.locator('#sym-source').selectOption('gpw');
  await page.locator('#sym-search').fill('CDR');
  const cdr = page.locator('#sym-results .sym-row', { hasText: 'CD Projekt' }).first();
  await expect(cdr).toBeVisible({ timeout: 20_000 });
  await cdr.click();
  await expect(page.locator('#pair')).toHaveValue('CDR');
  await expect.poll(async () => page.evaluate(() => window.__opencharts.getCandles().at(-1)?.close ?? 0), { timeout: 45_000 }).not.toBe(hour.close);
  const pl = await bars();
  expect(pl.n).toBeGreaterThan(10);
  expect(pl.close).toBeGreaterThan(pl.from);
  expect(pl.close).toBeLessThan(pl.to);
  expect(errors, errors.join('\n')).toEqual([]);
});
