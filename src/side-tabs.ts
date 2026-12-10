// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

const TAB_KEY = 'opencharts:side-tab';

type SideTab = 'watch' | 'draw';

function readTab(): SideTab {
  try {
    return localStorage.getItem(TAB_KEY) === 'draw' ? 'draw' : 'watch';
  } catch {
    return 'watch';
  }
}

export function initSideTabs(): void {
  const drawTab = document.querySelector<HTMLButtonElement>('#side-tab-draw');
  const watchPanel = document.querySelector<HTMLElement>('#side-watch');
  const drawPanel = document.querySelector<HTMLElement>('#side-draw');
  if (!drawTab || !watchPanel || !drawPanel) return;

  function show(tab: SideTab): void {
    const drawings = tab === 'draw';
    watchPanel!.hidden = drawings;
    drawPanel!.hidden = !drawings;
    drawTab!.setAttribute('aria-selected', drawings ? 'true' : 'false');
    drawTab!.classList.toggle('is-active', drawings);
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      /* ignore */
    }
  }

  drawTab.addEventListener('click', () => show(drawPanel!.hidden ? 'draw' : 'watch'));
  show(readTab());
}
