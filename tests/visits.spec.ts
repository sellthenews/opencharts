// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('the visit counter shows a number without the worker route', async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('abacus.jasoncameron.dev')) {
      const hit = url.includes('/hit/');
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ value: hit ? 7 : 6 }) });
    }
    if (url.endsWith('/visits')) {
      return route.fulfill({ status: 405, contentType: 'application/json', body: '{"error":"Method not allowed"}' });
    }
    return route.continue();
  });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  const count = page.locator('#visit-count');
  await expect(count).toBeVisible();
  await expect(count).toHaveText('7');
  await expect(count).toHaveAttribute('aria-label', /Visits/);
});

test('a working worker visit route is used instead of the fallback', async ({ page }) => {
  let fallback = 0;
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('abacus.jasoncameron.dev')) {
      fallback += 1;
      return route.fulfill({ status: 405, body: '' });
    }
    if (url.endsWith('/visits')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"n":42}' });
    }
    return route.continue();
  });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#visit-count')).toHaveText('42');
  expect(fallback).toBe(0);
});
