// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

const TAB_KEY = 'opencharts:side-tab';

type SideTab = 'tokens' | 'draw' | 'trade';

function readTab(): SideTab {
  try {
    const raw = localStorage.getItem(TAB_KEY);
    if (raw === 'draw' || raw === 'trade' || raw === 'tokens') return raw;
    if (raw === 'watch') return 'tokens';
  } catch {
    /* ignore */
  }
  return 'tokens';
}

export function initSideTabs(): void {
  const sidebar = document.querySelector<HTMLElement>('#sidebar');
  const tabs = document.querySelector<HTMLElement>('.side-tabs');
  const watchPanel = document.querySelector<HTMLElement>('#side-watch');
  const drawPanel = document.querySelector<HTMLElement>('#side-draw');
  const tradePanel = document.querySelector<HTMLElement>('#dex-panel');
  if (!sidebar || !tabs || !watchPanel || !drawPanel || !tradePanel) return;

  function show(tab: SideTab): void {
    sidebar!.dataset.side = tab;
    watchPanel!.hidden = tab !== 'tokens';
    drawPanel!.hidden = tab !== 'draw';
    tradePanel!.hidden = tab !== 'trade';
    tabs!.querySelectorAll<HTMLButtonElement>('[data-side]').forEach((btn) => {
      const on = btn.dataset.side === tab;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.classList.toggle('is-active', on);
    });
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      /* ignore */
    }
  }

  tabs.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-side]');
    const next = btn?.dataset.side;
    if (next === 'tokens' || next === 'draw' || next === 'trade') show(next);
  });

  document.querySelector('#watchlist')?.addEventListener('click', (ev) => {
    const el = ev.target as HTMLElement;
    if (el.closest('[data-star]')) return;
    if (!el.closest('.watch-row.is-token')) return;
    show('trade');
  });

  show(readTab());
}
