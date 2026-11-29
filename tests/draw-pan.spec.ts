// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test, type Page } from '@playwright/test';

async function waitReady(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
}

async function chartBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.locator('#chart-wrap').boundingBox();
  expect(box).toBeTruthy();
  return box!;
}

test('a drag on an unselected drawing pans the chart and leaves the drawing in place', async ({ page }) => {
  await waitReady(page);
  const b = await chartBox(page);
  await page.locator('#tool-rail [data-tool="trend"]').click();
  await page.mouse.click(b.x + b.width * 0.32, b.y + b.height * 0.38);
  await page.mouse.click(b.x + b.width * 0.58, b.y + b.height * 0.62);
  await page.locator('#cursor-tool').click();
  await page.mouse.click(b.x + b.width - 30, b.y + b.height - 30);
  await expect.poll(async () => page.evaluate(() => window.__opencharts.getSelectedId())).toBeNull();

  const before = await page.evaluate(() => {
    const d = window.__opencharts.getDrawings().find((x) => x.type === 'trend');
    return {
      price: d && d.type === 'trend' ? d.p1.price : null,
      time: d && d.type === 'trend' ? d.p1.time : null,
      range: window.__opencharts.getVisibleLogicalRange(),
    };
  });
  expect(before.price).not.toBeNull();
  const p1 = await page.evaluate(() => window.__opencharts.handlePage('p1'));
  const p2 = await page.evaluate(() => window.__opencharts.handlePage('p2'));
  expect(p1 && p2).toBeTruthy();
  const mid = { x: (p1!.x + p2!.x) / 2, y: (p1!.y + p2!.y) / 2 };
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x - 140, mid.y, { steps: 14 });
  await page.mouse.up();

  const afterPan = await page.evaluate(() => {
    const d = window.__opencharts.getDrawings().find((x) => x.type === 'trend');
    return {
      price: d && d.type === 'trend' ? d.p1.price : null,
      time: d && d.type === 'trend' ? d.p1.time : null,
      range: window.__opencharts.getVisibleLogicalRange(),
      sel: window.__opencharts.getSelectedId(),
    };
  });
  expect(afterPan.price).toBeCloseTo(before.price!, 8);
  expect(afterPan.time).toBe(before.time);
  expect(afterPan.sel).toBeNull();
  expect(Math.abs((afterPan.range?.from ?? 0) - (before.range?.from ?? 0))).toBeGreaterThan(0.2);

  const a = await page.evaluate(() => window.__opencharts.handlePage('p1'));
  const c = await page.evaluate(() => window.__opencharts.handlePage('p2'));
  expect(a && c).toBeTruthy();
  const hit = { x: (a!.x + c!.x) / 2, y: (a!.y + c!.y) / 2 };
  await page.mouse.click(hit.x, hit.y);
  await expect.poll(async () => page.evaluate(() => window.__opencharts.getSelectedId())).not.toBeNull();

  await page.mouse.move(hit.x, hit.y);
  await page.mouse.down();
  await page.mouse.move(hit.x, hit.y - 70, { steps: 10 });
  await page.mouse.up();
  const moved = await page.evaluate(() => {
    const d = window.__opencharts.getDrawings().find((x) => x.type === 'trend');
    return d && d.type === 'trend' ? d.p1.price : null;
  });
  expect(moved).not.toBeNull();
  expect(Math.abs(moved! - before.price!)).toBeGreaterThan(0.0000001);

  await page.mouse.click(b.x + 20, b.y + 20);
  await expect.poll(async () => page.evaluate(() => window.__opencharts.getSelectedId())).toBeNull();

  const anchored = moved;
  await page.evaluate(() => window.__opencharts.undo());
  const undone = await page.evaluate(() => {
    const d = window.__opencharts.getDrawings().find((x) => x.type === 'trend');
    return d && d.type === 'trend' ? d.p1.price : null;
  });
  expect(undone).toBeCloseTo(before.price!, 8);
  await page.evaluate(() => window.__opencharts.redo());
  const redone = await page.evaluate(() => {
    const d = window.__opencharts.getDrawings().find((x) => x.type === 'trend');
    return d && d.type === 'trend' ? d.p1.price : null;
  });
  expect(redone).toBeCloseTo(anchored!, 6);

  const end = await page.evaluate(() => window.__opencharts.handlePage('p1'));
  expect(end).toBeTruthy();
  await page.mouse.click(end!.x, end!.y);
  await page.keyboard.press('Delete');
  await expect.poll(async () => page.evaluate(() => window.__opencharts.getDrawings().some((d) => d.type === 'trend'))).toBe(false);
});

test('hline, rectangle, fib and text stay put until selected', async ({ page }) => {
  await waitReady(page);
  const b = await chartBox(page);

  async function priceOf(type: string): Promise<number | null> {
    return page.evaluate((kind) => {
      const d = window.__opencharts.getDrawings().find((x) => x.type === kind);
      if (!d) return null;
      if (d.type === 'hline') return d.price;
      if (d.type === 'rect' || d.type === 'fib' || d.type === 'trend') return d.p1.price;
      if (d.type === 'text') return d.p.price;
      return null;
    }, type);
  }

  async function panAcross(x: number, y: number): Promise<void> {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 90, y, { steps: 8 });
    await page.mouse.up();
  }

  await page.locator('#tool-rail [data-rail-caret="lines"]').click();
  await page.locator('#rail-flyout [data-tool="hline"]').click();
  const hy = b.y + b.height * 0.45;
  await page.mouse.click(b.x + b.width * 0.4, hy);
  await page.locator('#cursor-tool').click();
  await page.mouse.click(b.x + b.width - 28, b.y + b.height - 28);
  const hBefore = await priceOf('hline');
  await panAcross(b.x + b.width * 0.4, hy);
  expect(await priceOf('hline')).toBeCloseTo(hBefore!, 8);
  expect(await page.evaluate(() => window.__opencharts.getSelectedId())).toBeNull();

  await page.locator('#tool-rail [data-tool="rect"]').click();
  await page.mouse.click(b.x + b.width * 0.25, b.y + b.height * 0.3);
  await page.mouse.click(b.x + b.width * 0.45, b.y + b.height * 0.55);
  await page.locator('#cursor-tool').click();
  await page.mouse.click(b.x + b.width - 28, b.y + b.height - 36);
  const rBefore = await priceOf('rect');
  const rp1 = await page.evaluate(() => window.__opencharts.handlePage('p1'));
  const rp2 = await page.evaluate(() => window.__opencharts.handlePage('p2'));
  expect(rp1 && rp2).toBeTruthy();
  await panAcross((rp1!.x + rp2!.x) / 2, (rp1!.y + rp2!.y) / 2);
  expect(await priceOf('rect')).toBeCloseTo(rBefore!, 8);

  await page.locator('#tool-rail [data-tool="fib"]').click();
  await page.mouse.click(b.x + b.width * 0.2, b.y + b.height * 0.28);
  await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.7);
  await page.locator('#cursor-tool').click();
  await page.mouse.click(b.x + b.width - 36, b.y + b.height - 24);
  const fBefore = await priceOf('fib');
  const fp1 = await page.evaluate(() => window.__opencharts.handlePage('p1'));
  const fp2 = await page.evaluate(() => window.__opencharts.handlePage('p2'));
  expect(fp1 && fp2).toBeTruthy();
  await panAcross((fp1!.x + fp2!.x) / 2, (fp1!.y + fp2!.y) / 2);
  expect(await priceOf('fib')).toBeCloseTo(fBefore!, 8);

  page.once('dialog', (dialog) => dialog.accept('Hello'));
  await page.locator('#tool-rail [data-rail-caret="text"]').click();
  await page.locator('#rail-flyout [data-tool="text"]').click();
  const tx = b.x + b.width * 0.7;
  const ty = b.y + b.height * 0.35;
  await page.mouse.click(tx, ty);
  await page.locator('#cursor-tool').click();
  await page.mouse.click(b.x + b.width - 40, b.y + b.height - 48);
  const tBefore = await priceOf('text');
  await panAcross(tx, ty);
  expect(await priceOf('text')).toBeCloseTo(tBefore!, 8);
  expect(await page.evaluate(() => window.__opencharts.getSelectedId())).toBeNull();
});
