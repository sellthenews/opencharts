// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/** Cookie-free visit total from the Worker. Nothing is stored in the browser. */

import { getStocksProxyUrl } from './config';

export function initVisits(): void {
  const el = document.querySelector<HTMLElement>('#visit-count');
  const sep = document.querySelector<HTMLElement>('#visit-sep');
  const base = getStocksProxyUrl();
  if (!el || !sep || !base) return;
  void fetch(`${base}/visits`, { method: 'POST', headers: { Accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) return;
      const body = (await res.json()) as { n?: unknown };
      if (typeof body.n !== 'number' || !Number.isFinite(body.n)) return;
      el.textContent = body.n.toLocaleString('en-US');
      el.hidden = false;
      sep.hidden = false;
    })
    .catch(() => {
      /* counter stays hidden until the Worker route is deployed */
    });
}
