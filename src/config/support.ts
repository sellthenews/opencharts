// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Monthly support figures and payment links. The owner edits this file by hand.
 * Do not fetch these numbers from the network and do not invent a raised amount.
 * See docs/SUPPORT.md.
 */
export interface SupportConfig {
  /** Which month these figures belong to, `YYYY-MM`. */
  month: string;
  /** Monthly cost target, in US dollars. */
  goalUsd: number;
  /** Amount already received for `month`, in US dollars. */
  raisedUsd: number;
  /** Classic XRPL address. Empty hides the Xaman button. */
  xrpAddress: string;
  /** Destination tag, or null when the account does not use one. */
  destinationTag: number | null;
  /** Ko-fi page. Empty hides the link. */
  kofiUrl: string;
  /** GitHub Sponsors page. Empty hides the link. */
  githubSponsorsUrl: string;
}

export const SUPPORT_CONFIG: SupportConfig = {
  month: '2026-12',
  goalUsd: 20,
  raisedUsd: 0,
  xrpAddress: 'rEo9s1W4u1R5STTB287JxhxffSxDftVkPJ',
  destinationTag: null,
  kofiUrl: '',
  githubSponsorsUrl: '',
};

const CLASSIC_ADDRESS = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

export function supportAddress(config: SupportConfig): string {
  const address = config.xrpAddress.trim();
  return CLASSIC_ADDRESS.test(address) ? address : '';
}

export function supportTag(config: SupportConfig): number | null {
  const tag = config.destinationTag;
  if (tag == null || !Number.isInteger(tag) || tag < 0 || tag > 4_294_967_295) return null;
  return tag;
}

export function supportLink(url: string): string {
  const value = url.trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function formatSupportUsd(amount: number): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const digits = Number.isInteger(value) ? 0 : 2;
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function supportProgress(config: SupportConfig): { percent: number; text: string } {
  const goal = Number.isFinite(config.goalUsd) && config.goalUsd > 0 ? config.goalUsd : 0;
  const raised = Number.isFinite(config.raisedUsd) && config.raisedUsd > 0 ? config.raisedUsd : 0;
  const ratio = goal > 0 ? (raised / goal) * 100 : 0;
  const percent = Math.min(100, Math.max(0, ratio));
  const shown = Math.round(Math.max(0, ratio) * 10) / 10;
  const pct = Number.isInteger(shown) ? String(shown) : shown.toFixed(1);
  const text = `Keep Swapwick free — monthly costs: ${formatSupportUsd(goal)} · raised: ${formatSupportUsd(raised)} (${pct}%)`;
  return { percent, text };
}

/** Xaman payment request. `amount` is XRP or RLUSD, already filled in. */
export function xamanPayUrl(
  address: string,
  asset: 'xrp' | 'rlusd',
  tag: number | null,
  issued?: { currency: string; issuer: string },
  amount?: number,
): string {
  const base = `https://xaman.app/detect/request:${address}`;
  const params = new URLSearchParams();
  if (asset === 'rlusd' && issued) {
    params.set('currency', issued.currency);
    params.set('issuer', issued.issuer);
  }
  if (tag != null) params.set('dt', String(tag));
  if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) params.set('amount', String(amount));
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
