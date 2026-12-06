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
  const watchTab = document.querySelector<HTMLButtonElement>('#side-tab-watch');
  const drawTab = document.querySelector<HTMLButtonElement>('#side-tab-draw');
  const watchPanel = document.querySelector<HTMLElement>('#side-watch');
  const drawPanel = document.querySelector<HTMLElement>('#side-draw');
  if (!watchTab || !drawTab || !watchPanel || !drawPanel) return;

  function show(tab: SideTab): void {
    const drawings = tab === 'draw';
    watchPanel!.hidden = drawings;
    drawPanel!.hidden = !drawings;
    watchTab!.setAttribute('aria-selected', drawings ? 'false' : 'true');
    drawTab!.setAttribute('aria-selected', drawings ? 'true' : 'false');
    watchTab!.classList.toggle('is-active', !drawings);
    drawTab!.classList.toggle('is-active', drawings);
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      /* ignore */
    }
  }

  watchTab.addEventListener('click', () => show('watch'));
  drawTab.addEventListener('click', () => show('draw'));
  show(readTab());
}
