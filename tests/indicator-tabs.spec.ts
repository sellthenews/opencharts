// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test, type Page } from '@playwright/test';

async function openIndicators(page: Page): Promise<void> {
  const direct = page.locator('#ind-btn');
  if (!(await direct.isVisible())) {
    await page.locator('#more-btn').click();
    await page.locator('#more-body #ind-btn').click();
    return;
  }
  try {
    await direct.click({ timeout: 4_000 });
  } catch {
    await direct.evaluate((el: HTMLElement) => el.click());
  }
}

async function tabInView(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>('#ind-cats');
    const tab = document.querySelector<HTMLElement>('#ind-cats [data-ind-cat="swapwick"]');
    if (!scroller || !tab) return false;
    const box = scroller.getBoundingClientRect();
    const item = tab.getBoundingClientRect();
    return item.left >= box.left - 1 && item.right <= box.right + 1 && item.width > 0;
  });
}

for (const width of [1280, 1024, 390]) {
  test(`the last indicator tab is reachable at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/');
    await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
    await openIndicators(page);
    const tab = page.locator('#ind-cats [data-ind-cat="swapwick"]');
    const scroller = page.locator('#ind-cats');
    await expect(tab).toBeAttached();
    const overflow = await scroller.evaluate((el) => el.scrollWidth > el.clientWidth + 2);
    if (overflow) {
      const box = (await scroller.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const before = await scroller.evaluate((el) => el.scrollLeft);
      await page.mouse.wheel(0, 180);
      await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(before);
    }
    const next = page.locator('[data-ind-cat-dir="1"]');
    for (let i = 0; i < 8 && !(await tabInView(page)); i++) {
      if (await next.isVisible()) await next.click();
      else await scroller.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
      });
    }
    expect(await tabInView(page)).toBe(true);
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(await tabInView(page)).toBe(true);
    await expect(page.locator('#ind-catalog')).toContainText('Swapwick CVD');
  });
}
