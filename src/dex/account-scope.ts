// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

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
