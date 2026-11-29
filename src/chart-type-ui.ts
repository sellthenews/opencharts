// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { applyStaticDom, onLangChange, t } from './i18n';
import { CHART_TYPE_GROUPS, CHART_TYPE_LABEL, type ChartTypeId } from './chart-types';

/** Small glyphs so the chart-type menu is readable without reading every label. */
const GLYPH: Record<string, string> = {
  candles: '<path d="M5 3v12M4 6h2v5H4zM9 2v14M8 5h2v6H8zM13 4v11M12 7h2v5h-2z" fill="currentColor"/>',
  hollow: '<path d="M5 3v12M4 6h2v5H4zM9 2v14M13 4v11" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 5h2v6H8z" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  bars: '<path d="M4 4v10M4 6h3M4 12H2M9 3v12M9 5h3M9 13H7M14 5v9M14 7h3M14 12h-2" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  heikin: '<path d="M4 4v10M3.2 7h1.6v4H3.2zM9 3v12M8.2 6h1.6v5H8.2zM14 5v9M13.2 8h1.6v3h-1.6z" fill="currentColor"/>',
  'high-low': '<path d="M5 3v12M9 4v10M13 6v8" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  line: '<path d="M2 13 6 8l3 3 7-8" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  'line-markers': '<path d="M2 13 6 8l3 3 7-8" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="6" cy="8" r="1.2" fill="currentColor"/><circle cx="9" cy="11" r="1.2" fill="currentColor"/><circle cx="16" cy="3" r="1.2" fill="currentColor"/>',
  stepline: '<path d="M2 13h4V8h4v3h6V4" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  area: '<path d="M2 14 6 8l3 3 7-8v11H2z" fill="currentColor" opacity="0.35"/><path d="M2 14 6 8l3 3 7-8" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  'hlc-area': '<path d="M2 12c3-6 5-2 8-5s4 1 6-3v8H2z" fill="currentColor" opacity="0.3"/><path d="M2 12c3-6 5-2 8-5s4 1 6-3" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  baseline: '<path d="M2 9h14" stroke="currentColor" stroke-width="1" opacity="0.5"/><path d="M2 12 6 6l4 5 6-7" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  columns: '<path d="M3 14V8h2v6zM8 14V4h2v10zM13 14V7h2v7z" fill="currentColor"/>',
  renko: '<path d="M3 12h4V8h4V4h4" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  kagi: '<path d="M4 14V6h5v8h5V3" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  pnf: '<path d="M3 12 7 4M5 12 9 4M11 4l4 8M13 4l4 8" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  linebreak: '<path d="M3 11h3V6h3v7h3V4h3" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  range: '<path d="M4 5h10v3H4zM4 10h10v3H4z" fill="currentColor"/>',
};

export function chartTypeGlyph(id: string): string {
  const body = GLYPH[id] ?? GLYPH.candles;
  return `<svg class="chart-type-glyph" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">${body}</svg>`;
}

export function syncChartTypeChrome(type: ChartTypeId): void {
  const btn = document.querySelector<HTMLButtonElement>('#chart-type-btn');
  if (btn) {
    const label = t(CHART_TYPE_LABEL[type]);
    btn.title = `${t('toolbar.chartTypeTitle')} — ${label}`;
    btn.setAttribute('aria-label', btn.title);
    btn.dataset.chartType = type;
    const icon = btn.querySelector('.chart-type-icon');
    if (icon) icon.outerHTML = chartTypeGlyph(type).replace('chart-type-glyph', 'chart-type-icon');
  }
  document.querySelectorAll<HTMLButtonElement>('#chart-type-menu [data-chart-type]').forEach((el) => {
    const on = el.dataset.chartType === type;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-checked', on ? 'true' : 'false');
  });
}

export function fillChartTypeMenu(): void {
  const menu = document.querySelector<HTMLElement>('#chart-type-list');
  if (!menu) return;
  const parts: string[] = [];
  for (const group of CHART_TYPE_GROUPS) {
    parts.push(`<p class="chart-type-heading" data-i18n="${group.labelKey}"></p>`);
    parts.push('<div class="chart-type-grid" role="none">');
    for (const id of group.types) {
      parts.push(
        `<button type="button" role="menuitemradio" data-chart-type="${id}">${chartTypeGlyph(id)}<span data-i18n="${CHART_TYPE_LABEL[id]}"></span></button>`,
      );
    }
    parts.push('</div>');
  }
  menu.innerHTML = parts.join('');
  applyStaticDom(menu);
}

export function initChartTypeMenu(opts: { getType: () => ChartTypeId; setType: (type: ChartTypeId) => void }): void {
  const wrap = document.querySelector<HTMLElement>('#chart-type-wrap');
  const btn = document.querySelector<HTMLButtonElement>('#chart-type-btn');
  const menu = document.querySelector<HTMLElement>('#chart-type-menu');
  if (!wrap || !btn || !menu) return;

  fillChartTypeMenu();
  syncChartTypeChrome(opts.getType());

  const close = (): void => {
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  };

  const open = (): void => {
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
  };

  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (menu.hidden) open();
    else close();
  });

  menu.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (target?.closest('[data-close-chart-type]')) {
      close();
      return;
    }
    const item = target?.closest<HTMLButtonElement>('[data-chart-type]');
    if (!item?.dataset.chartType) return;
    opts.setType(item.dataset.chartType as ChartTypeId);
    close();
  });

  document.addEventListener('pointerdown', (ev) => {
    if (menu.hidden) return;
    const node = ev.target as Node | null;
    if (node && wrap.contains(node)) return;
    close();
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !menu.hidden) close();
  });

  onLangChange(() => {
    applyStaticDom(menu);
    syncChartTypeChrome(opts.getType());
  });
}
