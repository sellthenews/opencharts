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

/** Pull the xApp user store into localStorage. Local keys remain the fallback. */
export async function hydrateXappState(address: string, store: UserStore): Promise<void> {
  setAccountScope(address);
  remote = store;
  try {
    const data = await store.get('swapwickstate');
    if (!data || typeof data !== 'object') return;
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (!key.startsWith('opencharts:') || typeof value !== 'string' || isWatchedAddressKey(key)) continue;
      localStorage.setItem(scopedStorageKey(key), value);
    }
  } catch {
    /* localStorage fallback */
  }
}

export function queueXappStateSave(): void {
  if (!remote || !account) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    if (!remote || !account) return;
    const blob: Record<string, string> = {};
    const prefix = `opencharts:${account}:`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const logical = `opencharts:${key.slice(prefix.length)}`;
      if (isWatchedAddressKey(key) || isWatchedAddressKey(logical)) continue;
      const value = localStorage.getItem(key);
      if (value != null) blob[logical] = value;
    }
    void remote.set('swapwickstate', blob).catch(() => undefined);
  }, 500);
}
