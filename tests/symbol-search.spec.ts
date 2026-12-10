// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('symbol search: type sol, pick a result, chart loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#pair')).toHaveValue('amm:xrpl:rhWTXC2m2gGGA9WozUaoMm6kLAVPb1tcS3');

  await page.locator('#pair-btn').click();
  const input = page.locator('#sym-search');
  await expect(input).toBeVisible();
  await input.fill('solo');

  const row = page.locator('#sym-results .sym-row').first();
  await expect(row).toBeVisible({ timeout: 45_000 });
  await expect(row.locator('.asset-icon')).toBeVisible();
  const label = (await row.locator('.sym-label').textContent()) ?? '';
  expect(label.toLowerCase()).toContain('solo');
  await row.click();

  await expect(page.locator('#sym-modal')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(page.locator('#status')).not.toHaveClass(/is-error/);
  await expect(page.locator('#pair-btn')).toHaveAttribute('data-pair-label', /^SOLO$/i);
});
