// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { expect, test } from '@playwright/test';

test('OHLC readout is a centered pill under the exchange strip', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  const pill = page.locator('#ohlc-legend');
  await expect(pill).toBeVisible();
  await expect(pill.locator('.ohlc-item')).toHaveCount(4);
  await expect(pill.locator('.ohlc-chg')).toBeVisible();

  const place = await page.evaluate(() => {
    const legend = document.querySelector<HTMLElement>('#ohlc-legend')!;
    const chart = document.querySelector<HTMLElement>('#chart-wrap')!;
    const strip = document.querySelector<HTMLElement>('#xrp-strip')!;
    const label = document.querySelector<HTMLElement>('#ind-labels .ind-label-stack[data-pane="0"]');
    const lr = legend.getBoundingClientRect();
    const cr = chart.getBoundingClientRect();
    const sr = strip.getBoundingClientRect();
    const row = legend.querySelector('.ohlc-row');
    return {
      inside: chart.contains(legend),
      legendCenter: lr.left + lr.width / 2,
      chartCenter: cr.left + cr.width / 2,
      belowStrip: lr.top - sr.bottom,
      withinChartTop: lr.top - cr.top,
      withinChart: lr.left >= cr.left - 1 && lr.right <= cr.right + 1,
      dir: row?.getAttribute('data-dir') ?? '',
      labelLeft: label ? label.getBoundingClientRect().left - cr.left : null,
      labelRight: label ? label.getBoundingClientRect().right : null,
      pillLeft: lr.left,
      labelTop: label ? label.getBoundingClientRect().top : null,
      pillBottom: lr.bottom,
    };
  });

  expect(place.inside).toBe(true);
  expect(Math.abs(place.legendCenter - place.chartCenter)).toBeLessThan(8);
  expect(place.belowStrip).toBeGreaterThan(-2);
  expect(place.belowStrip).toBeLessThan(24);
  expect(place.withinChartTop).toBeGreaterThan(0);
  expect(place.withinChartTop).toBeLessThan(20);
  expect(place.withinChart).toBe(true);
  expect(['up', 'down']).toContain(place.dir);
  expect(place.labelLeft).not.toBeNull();
  expect(place.labelLeft!).toBeLessThan(40);
  const sideBySide = place.labelRight! <= place.pillLeft + 4;
  const stacked = place.labelTop! >= place.pillBottom - 4;
  expect(sideBySide || stacked).toBe(true);

  await page.setViewportSize({ width: 390, height: 800 });
  await page.waitForTimeout(200);
  const phone = await page.evaluate(() => {
    const legend = document.querySelector<HTMLElement>('#ohlc-legend')!;
    const chart = document.querySelector<HTMLElement>('#chart-wrap')!;
    const label = document.querySelector<HTMLElement>('#ind-labels .ind-label-stack[data-pane="0"]');
    const lr = legend.getBoundingClientRect();
    const cr = chart.getBoundingClientRect();
    const lab = label?.getBoundingClientRect();
    return {
      centerDelta: Math.abs(lr.left + lr.width / 2 - (cr.left + cr.width / 2)),
      inside: lr.left >= cr.left - 1 && lr.right <= cr.right + 1 && lr.top >= cr.top,
      wrapsOrFits: lr.height < 64,
      labelBelow: lab ? lab.top >= lr.bottom - 6 : true,
      labelLeft: lab ? lab.left - cr.left : 0,
    };
  });
  expect(phone.centerDelta).toBeLessThan(10);
  expect(phone.inside).toBe(true);
  expect(phone.wrapsOrFits).toBe(true);
  expect(phone.labelBelow).toBe(true);
  expect(phone.labelLeft).toBeLessThan(24);
});
