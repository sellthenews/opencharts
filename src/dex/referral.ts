// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { CLASSIC_ADDRESS_RE } from '../sources/ledger-tokens';
import { isClassicAddress } from './wallet-pnl';

const KEY = 'swapwick-ref';

/** `?ref=r...` when it has the classic alphabet. Checksum is checked before it is stored. */
export function referralFromSearch(search: string): string | null {
  const ref = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('ref')?.trim() ?? '';
  return CLASSIC_ADDRESS_RE.test(ref) ? ref : null;
}

export async function captureReferral(search: string = globalThis.location?.search ?? ''): Promise<void> {
  const ref = referralFromSearch(search);
  if (!ref || !(await isClassicAddress(ref))) return;
  try {
    localStorage.setItem(KEY, ref);
  } catch {
    /* private mode */
  }
}

export function loadReferral(): string | null {
  try {
    const ref = localStorage.getItem(KEY)?.trim() ?? '';
    return CLASSIC_ADDRESS_RE.test(ref) ? ref : null;
  } catch {
    return null;
  }
}
