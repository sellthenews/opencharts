// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

const WATCHED_ADDRESS_KEYS = ['opencharts:watch-wallet', 'opencharts:dex-watch-address'];

export function isWatchedAddressKey(key: string): boolean {
  return WATCHED_ADDRESS_KEYS.includes(key) || key.endsWith(':watch-wallet') || key.endsWith(':dex-watch-address');
}

/** Drop typed watch addresses, including copies stored under an xApp account. */
export function clearWatchedAddresses(): void {
  try {
    const drop: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && isWatchedAddressKey(key)) drop.push(key);
    }
    for (const key of drop) localStorage.removeItem(key);
  } catch {
    /* private mode */
  }
}

/** Classic address of the signed-in xApp account. Empty outside that session. */
let account: string | null = null;

export function setAccountScope(address: string | null): void {
  account = address && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(address) ? address : null;
}

export function accountScope(): string | null {
  return account;
}

/** Drawings, templates, and chart settings for the xApp account live under its r-address. */
export function scopedStorageKey(key: string): string {
  if (!account || !key.startsWith('opencharts:')) return key;
  return `opencharts:${account}:${key.slice('opencharts:'.length)}`;
}

type UserStore = {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: unknown) => Promise<unknown>;
};

let remote: UserStore | null = null;
let saveTimer = 0;
let mirroring = false;
let hooked = false;

/** Caches are large and not the user's drawings or settings. */
function persistable(key: string): boolean {
  if (!key.startsWith('opencharts:')) return false;
  if (isWatchedAddressKey(key)) return false;
  if (/candle|icon-cache|token-snapshot|amm-rank|xrpl-tokens|gt-cache|visits|xaman-user-token/.test(key)) return false;
  return true;
}

function installMirror(): void {
  if (hooked || typeof localStorage === 'undefined' || typeof Storage === 'undefined') return;
  hooked = true;
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key: string, value: string): void {
    orig.call(this, key, value);
    if (this === localStorage && !mirroring && persistable(key)) queueXappStateSave();
  };
}

const USER_STORE_KEY = 'swapwickstate';

function otherAccountKey(key: string): boolean {
  if (!account) return false;
  const match = /^opencharts:(r[1-9A-HJ-NP-Za-km-z]{24,34}):/.exec(key);
  return Boolean(match && match[1] !== account);
}

/** Drawings and settings currently in localStorage, ready for the user store. */
function localState(): Record<string, string> {
  const blob: Record<string, string> = {};
  const prefix = account ? `opencharts:${account}:` : '';
  const scoped: Array<[string, string]> = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !persistable(key) || otherAccountKey(key)) continue;
    const value = localStorage.getItem(key);
    if (value == null) continue;
    if (prefix && key.startsWith(prefix)) {
      const logical = `opencharts:${key.slice(prefix.length)}`;
      if (persistable(logical)) scoped.push([logical, value]);
      continue;
    }
    blob[key] = value;
  }
  for (const [key, value] of scoped) blob[key] = value;
  return blob;
}

function storedState(data: unknown): Record<string, string> | null {
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data) as unknown;
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (!persistable(key) || typeof value !== 'string') continue;
    out[key] = value;
  }
  return Object.keys(out).length ? out : null;
}

/** Copy the user store into localStorage. localStorage is the cache the chart reads. */
function cacheStoredState(entries: Record<string, string>): void {
  mirroring = true;
  try {
    for (const [key, value] of Object.entries(entries)) {
      localStorage.setItem(scopedStorageKey(key), value);
      if (!key.includes(':drawings:')) localStorage.setItem(key, value);
    }
  } finally {
    mirroring = false;
  }
}

/**
 * The xApp user store is the source of truth. localStorage is the cache.
 * An empty store is filled from local drawings and settings before anything is overwritten.
 */
export async function hydrateXappState(address: string, store: UserStore): Promise<void> {
  setAccountScope(address);
  remote = store;
  installMirror();
  try {
    const saved = storedState(await store.get(USER_STORE_KEY));
    if (saved) {
      cacheStoredState(saved);
    } else {
      const local = localState();
      if (Object.keys(local).length) await store.set(USER_STORE_KEY, local);
    }
  } catch {
    mirroring = false;
    /* localStorage remains the fallback */
  }
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('opencharts:xapp-hydrated'));
}

export function queueXappStateSave(): void {
  if (!remote || !account) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    if (!remote || !account) return;
    const blob = localState();
    void remote.set(USER_STORE_KEY, blob).catch(() => undefined);
  }, 500);
}
