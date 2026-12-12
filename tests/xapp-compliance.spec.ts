// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('xApp is transparent, hides Connect, and shows policies in More', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/?xapp=1&xAppStyle=LIGHT');
  await expect(page.locator('html')).toHaveClass(/xapp/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'swapwick');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)').toBeTruthy();

  await expect(page.locator('#connect-wallet-btn')).toBeHidden();
  await expect(page.locator('#xapp-legal')).toHaveCount(0);
  await expect(page.locator('#xapp-close')).toHaveCount(0);
  await expect(page.locator('#dex-foot')).toBeHidden();
  await expect(page.locator('.dex-custody')).toHaveCount(0);
  await expect(page.getByText('Non-custodial: Swapwick never holds')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-xapp-tab', 'trade');
  await page.locator('#app').waitFor({ state: 'attached' });
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.locator('#xapp-tabs [data-xapp-panel="chart"]').evaluate((btn: HTMLButtonElement) => btn.click());
  await page.locator('#more-btn').evaluate((btn: HTMLButtonElement) => btn.click());
  const legal = page.locator('#xapp-more-legal');
  await expect(legal).toBeVisible();
  await expect(legal).toContainText('Swapwick is an independent app, not affiliated with XRPL Labs or Xaman');
  await expect(page.locator('#xapp-support')).toBeVisible();
  await expect(page.locator('#xapp-privacy')).toBeVisible();
  await expect(page.locator('#xapp-terms')).toBeVisible();
  await expect(legal.locator('a[href="./terms.html"]')).toHaveCount(0);
  await page.locator('#more-close').evaluate((btn: HTMLButtonElement) => btn.click());
  await page.locator('#settings-btn').evaluate((btn: HTMLButtonElement) => btn.click());
  await expect(page.locator('#settings-privacy')).toBeHidden();
  await expect(page.locator('#settings-terms')).toBeHidden();
  await page.locator('#settings-close').evaluate((btn: HTMLButtonElement) => btn.click());

  await expect(page.locator('[data-xapp-tab="swap"]')).toHaveCount(0);
  await page.locator('#xapp-tabs [data-xapp-panel="trade"]').evaluate((btn: HTMLButtonElement) => btn.click());
  await page.locator('[data-dex-tab="swap"]').evaluate((btn: HTMLButtonElement) => btn.click());
  await expect(page.locator('#xaman-btn')).toBeHidden();
  await expect(page.locator('#dex-panel')).toBeVisible();
  await expect(page.locator('[data-dex-fees]')).toBeVisible();

  const wide = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  expect(wide).toBeTruthy();
});

test('xAppToken alone is the xApp, with no other login and a close command', async ({ page }) => {
  await page.addInitScript(() => {
    const view = window as Window & { ReactNativeWebView?: { postMessage: (message: string) => void }; __xappMsgs?: string[] };
    view.__xappMsgs = [];
    view.ReactNativeWebView = {
      postMessage(message: string) {
        view.__xappMsgs?.push(message);
      },
    };
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/?xAppToken=00000000-1337-4000-9000-000000000000');
  await expect(page.locator('html')).toHaveClass(/xapp/);
  await expect(page.locator('#connect-wallet-btn')).toBeHidden();
  await expect(page.locator('#header-account')).toBeHidden();
  await expect(page.locator('#account-modal')).toBeHidden();
  await expect(page.locator('#fav-bar')).toBeHidden();
  await expect(page.locator('#settings-chart-look')).toHaveCount(0);
  await expect(page.locator('#xapp-close')).toHaveCount(0);
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.locator('#xapp-tabs [data-xapp-panel="chart"]').evaluate((btn: HTMLButtonElement) => btn.click());
  await page.locator('#more-btn').evaluate((btn: HTMLButtonElement) => btn.click());
  await page.locator('#xapp-privacy').evaluate((btn: HTMLButtonElement) => btn.click());
  await expect.poll(() => page.evaluate(() => (window as Window & { __xappMsgs?: string[] }).__xappMsgs ?? [])).toEqual(
    expect.arrayContaining([expect.stringContaining('"command":"openBrowser"')]),
  );
  const messages = await page.evaluate(() => (window as Window & { __xappMsgs?: string[] }).__xappMsgs ?? []);
  expect(messages.some((raw) => raw.includes('https://swapwick.com/privacy.html'))).toBeTruthy();
  expect(messages.some((raw) => raw.includes('"command":"close"'))).toBeFalsy();
  await expect(page.locator('#legal-overlay')).toBeHidden();
  await page.locator('#settings-btn').evaluate((btn: HTMLButtonElement) => btn.click());
  await expect(page.locator('#settings-menu')).toBeVisible();
  await expect(page.locator('#settings-account')).toBeHidden();
});

test('xApp stays inside the screen at 360px', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await ctx.newPage();
  await page.goto('/?xapp=1&xAppStyle=MOONLIGHT');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'swapwick');
  await expect(page.locator('#xapp-tabs button').first()).toBeVisible();
  const box = await page.locator('#xapp-tabs button').first().boundingBox();
  expect(box && box.height).toBeGreaterThanOrEqual(40);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth <= 361);
  expect(scroll).toBeTruthy();
  await ctx.close();
});
