// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { showHome } from './intro';
import { xappActive } from './dex/xapp';

/** The chart is open without a Swapwick account. Xaman is the only wallet. */
export function initChartGate(): void {
  document.querySelector('#sign-gate-back')?.addEventListener('click', () => {
    if (!xappActive()) showHome();
  });
  document.querySelector('#sign-gate-home')?.addEventListener('click', () => {
    if (!xappActive()) showHome();
  });
}
