// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Cookie-free visit total.
 * The Worker route is used when it answers. Until that deploy, a public counter
 * that sets no cookie is used, and only once per browser session.
 */

import { getStocksProxyUrl } from './config';
import { t } from './i18n';

const SESSION_KEY = 'opencharts:visit-counted';
const FALLBACK_NS = 'swapwick.com';
const FALLBACK_KEY = 'visits';

function show(el: HTMLElement, sep: HTMLElement, n: number): void {
  const label = t('visits.label');
  el.textContent = n.toLocaleString('en-US');
  el.title = label;
  el.setAttribute('aria-label', `${label} ${n.toLocaleString('en-US')}`);
  el.hidden = false;
  sep.hidden = false;
}

async function workerCount(base: string): Promise<number | null> {
  try {
    const res = await fetch(`${base}/visits`, { method: 'POST', headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const body = (await res.json()) as { n?: unknown };
    return typeof body.n === 'number' && Number.isFinite(body.n) && body.n >= 0 ? body.n : null;
  } catch {
    return null;
  }
}

async function fallbackCount(): Promise<number | null> {
  let counted = false;
  try {
    counted = sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    counted = false;
  }
  const action = counted ? 'get' : 'hit';
  try {
    const res = await fetch(`https://abacus.jasoncameron.dev/${action}/${FALLBACK_NS}/${FALLBACK_KEY}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { value?: unknown };
    if (typeof body.value !== 'number' || !Number.isFinite(body.value) || body.value < 0) return null;
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      /* private mode: the next load may count again, still no cookie */
    }
    return body.value;
  } catch {
    return null;
  }
}

export function initVisits(): void {
  const pairs: Array<[string, string]> = [
    ['#visit-count', '#visit-sep'],
    ['#hero-visits', '#hero-visits-sep'],
  ];
  const nodes = pairs
    .map(([count, sep]) => {
      const el = document.querySelector<HTMLElement>(count);
      const mark = document.querySelector<HTMLElement>(sep);
      return el && mark ? ([el, mark] as const) : null;
    })
    .filter((pair): pair is readonly [HTMLElement, HTMLElement] => pair !== null);
  if (!nodes.length) return;
  void (async () => {
    const base = getStocksProxyUrl();
    const fromWorker = base ? await workerCount(base) : null;
    const n = fromWorker ?? (await fallbackCount());
    if (n === null) return;
    for (const [el, sep] of nodes) show(el, sep, n);
  })();
}
