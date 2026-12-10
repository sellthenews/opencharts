// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { CURATED_XRPL_PAIRS, XRPL_DEFAULT_PAIR } from './sources/ledger-tokens';
import { lookupDexPair } from './sources/dex';

/** Bump when saved markets must be filtered again. */
export const MARKET_STATE_VERSION = 2;
const VERSION_KEY = 'opencharts:market-state';

const WATCH_KEY = 'opencharts:watchlists';
const LAYOUT_KEY = 'opencharts:layout';
const RECENT_KEY = 'opencharts:sym-recent';
const COMPARE_KEY = 'opencharts:compare';
const NETWORK_KEY = 'opencharts:dex-network';
const PRE_DEX_KEY = 'opencharts:pre-dex';

/**
 * XRPL and Xahau markets only. Curated XRPL tokens still use a `gt:xrpl:` id;
 * those stay. Other chains, CEX, Yahoo, and non-ledger Gecko pools do not.
 */
export function isKeptMarket(sourceId: string, pairId: string): boolean {
  if (sourceId !== 'dex' || !pairId) return false;
  const ref = lookupDexPair(pairId);
  if (!ref) return false;
  return ref.networkId === 'xrpl' || ref.networkId === 'xahau';
}

function defaultWatchItems(): { sourceId: string; pairId: string }[] {
  const ids = [XRPL_DEFAULT_PAIR.id];
  for (const base of ['PHNIX', 'SOLO', 'CORE', 'XPM']) {
    const hit = CURATED_XRPL_PAIRS.find((pair) => pair.base === base);
    if (hit && !ids.includes(hit.id)) ids.push(hit.id);
  }
  return ids.map((pairId) => ({ sourceId: 'dex', pairId }));
}

function filterItems(raw: unknown): { sourceId: string; pairId: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item) => item && isKeptMarket(String(item.sourceId ?? ''), String(item.pairId ?? ''))).map((item) => ({
    sourceId: 'dex',
    pairId: String(item.pairId),
  }));
}

export function sanitizeWatchJson(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { lists?: unknown; activeId?: string };
    if (!Array.isArray(parsed.lists)) return raw;
    const lists = parsed.lists.map((list) => {
      if (!list || typeof list !== 'object') return list;
      const row = list as { items?: unknown; sections?: unknown };
      const sections = Array.isArray(row.sections)
        ? row.sections.map((section) => {
            if (!section || typeof section !== 'object') return section;
            return { ...section, items: filterItems((section as { items?: unknown }).items) };
          })
        : row.sections;
      return { ...row, items: filterItems(row.items), sections };
    });
    const kept = lists.reduce((n, list) => {
      if (!list || typeof list !== 'object') return n;
      const row = list as { items?: unknown[]; sections?: { items?: unknown[] }[] };
      return n + (row.items?.length ?? 0) + (row.sections ?? []).reduce((s, sec) => s + (sec.items?.length ?? 0), 0);
    }, 0);
    if (kept === 0 && lists.length) {
      const first = lists[0] && typeof lists[0] === 'object' ? { ...(lists[0] as object), items: defaultWatchItems(), sections: [] } : lists[0];
      lists[0] = first;
    }
    return JSON.stringify({ ...parsed, lists });
  } catch {
    return raw;
  }
}

export function sanitizeLayoutJson(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { sourceId?: string; pairId?: string; theme?: string; extras?: { sourceId?: string; pairId?: string }[] };
    parsed.theme = 'swapwick';
    const keepMain = isKeptMarket(String(parsed.sourceId ?? ''), String(parsed.pairId ?? ''));
    if (!keepMain) {
      parsed.sourceId = 'dex';
      parsed.pairId = XRPL_DEFAULT_PAIR.id;
    }
    if (Array.isArray(parsed.extras)) {
      parsed.extras = parsed.extras.map((extra) =>
        isKeptMarket(String(extra?.sourceId ?? ''), String(extra?.pairId ?? ''))
          ? extra
          : { ...extra, sourceId: 'dex', pairId: XRPL_DEFAULT_PAIR.id },
      );
    }
    return JSON.stringify(parsed);
  } catch {
    return raw;
  }
}

export function sanitizeRecentJson(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { sourceId?: string; id?: string }[];
    if (!Array.isArray(parsed)) return raw;
    return JSON.stringify(parsed.filter((row) => isKeptMarket(String(row?.sourceId ?? ''), String(row?.id ?? ''))));
  } catch {
    return raw;
  }
}

export function sanitizeCompareJson(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { sourceId?: string; pairId?: string }[];
    if (!Array.isArray(parsed)) return raw;
    return JSON.stringify(parsed.filter((row) => isKeptMarket(String(row?.sourceId ?? ''), String(row?.pairId ?? ''))));
  } catch {
    return raw;
  }
}

function deadKey(key: string): boolean {
  if (key.startsWith('opencharts:symbols:') && key !== 'opencharts:symbols:dex') return true;
  if (key.startsWith('opencharts:candles:') && !key.startsWith('opencharts:candles:dex:')) return true;
  const drawing = /^opencharts:drawings:([^:]+):(.+)$/.exec(key);
  if (drawing && !isKeptMarket(drawing[1]!, drawing[2]!)) return true;
  if (key.startsWith('opencharts:dex-pair:') && !key.endsWith(':xrpl') && !key.endsWith(':xahau')) return true;
  return false;
}

/** Drop stock, CEX, Yahoo, and Gecko values from a sync blob. Ledger keys stay. */
export function sanitizeSyncData(data: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (deadKey(key)) continue;
    if (key === WATCH_KEY) out[key] = sanitizeWatchJson(value);
    else if (key === LAYOUT_KEY) out[key] = sanitizeLayoutJson(value);
    else if (key === RECENT_KEY) out[key] = sanitizeRecentJson(value);
    else if (key === COMPARE_KEY) out[key] = sanitizeCompareJson(value);
    else if (key === PRE_DEX_KEY) {
      try {
        const parsed = JSON.parse(value) as { sourceId?: string; pairId?: string };
        if (isKeptMarket(String(parsed.sourceId ?? ''), String(parsed.pairId ?? ''))) out[key] = value;
      } catch {
        /* drop */
      }
    } else if (key === 'opencharts:theme') {
      out[key] = 'swapwick';
    } else if (key === NETWORK_KEY) {
      out[key] = value === 'xrpl' || value === 'xahau' ? value : 'xrpl';
    } else if (key.startsWith('opencharts:dex-pair:')) {
      if (!value.startsWith('gt:') && isKeptMarket('dex', value)) out[key] = value;
    } else out[key] = value;
  }
  return out;
}

function readStore(store: Storage): string[] {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key) keys.push(key);
  }
  return keys;
}

/** Rewrite local and session storage once per version, and again if the marker is missing. */
export function migrateMarketState(): void {
  try {
    if (localStorage.getItem(VERSION_KEY) === String(MARKET_STATE_VERSION)) return;
  } catch {
    return;
  }
  const stores = [localStorage, sessionStorage];
  for (const store of stores) {
    let keys: string[] = [];
    try {
      keys = readStore(store);
    } catch {
      continue;
    }
    const bag: Record<string, string> = {};
    for (const key of keys) {
      if (!key.startsWith('opencharts:')) continue;
      const value = store.getItem(key);
      if (value != null) bag[key] = value;
    }
    const cleaned = sanitizeSyncData(bag);
    for (const key of Object.keys(bag)) {
      if (!(key in cleaned)) store.removeItem(key);
      else if (cleaned[key] !== bag[key]) store.setItem(key, cleaned[key]!);
    }
  }
  try {
    localStorage.setItem(VERSION_KEY, String(MARKET_STATE_VERSION));
  } catch {
    /* private mode */
  }
}
