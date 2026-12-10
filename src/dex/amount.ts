// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { priceDecimals } from '../ohlc-legend';

/**
 * Plain number for an editable amount field. No thousands separators:
 * a grouped value such as 154,626.42 was being rewritten to 154.626.42
 * and then parsed as nothing.
 */
export function formatAmountInput(n: number, digits = 8): string {
  if (!Number.isFinite(n)) return '';
  if (n === 0) return '0';
  const abs = Math.abs(n);
  const places = Math.min(12, Math.max(digits, abs < 1 ? priceDecimals(abs) : 0));
  const text = abs.toFixed(places).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  return n < 0 ? `-${text}` : text;
}

function groupsOfThree(head: string, sep: string): boolean {
  const parts = head.split(sep);
  if (parts.length < 2) return false;
  if (!/^\d{1,3}$/.test(parts[0] ?? '')) return false;
  return parts.slice(1).every((part) => /^\d{3}$/.test(part));
}

/**
 * Read an amount. Spaces and nbsp are ignored. A single separator is the
 * decimal mark. With several separators, the last one is the decimal mark
 * only when it is not a thousands group (exactly three trailing digits and
 * the earlier groups are thousands). Empty or garbage is NaN, never 0.
 */
export function parseAmount(raw: string): number {
  const text = raw.replace(/[\u00a0\u202f\s]/g, '').trim();
  if (!text) return NaN;
  const sign = text.startsWith('-') ? '-' : '';
  const body = text.replace(/^[-+]/, '');
  if (!/^\d[\d.,]*$/.test(body) && !/^\d+$/.test(body)) return NaN;
  if (!/^[\d.,]+$/.test(body)) return NaN;
  const seps = body.match(/[.,]/g) ?? [];
  if (seps.length <= 1) {
    const n = Number(sign + (seps.length === 0 ? body : body.replace(',', '.')));
    return Number.isFinite(n) ? n : NaN;
  }
  let canonical: string;
  {
    const sep = seps[seps.length - 1]!;
    const lastAt = body.lastIndexOf(sep);
    const trailing = body.slice(lastAt + 1);
    const head = body.slice(0, lastAt);
    const oneKind = seps.every((item) => item === seps[0]);
    if (oneKind && trailing.length === 3 && groupsOfThree(head, seps[0]!)) canonical = body.replace(/[.,]/g, '');
    else {
      const digits = head.replace(/[.,]/g, '');
      if (!/^\d+$/.test(digits) || !/^\d*$/.test(trailing)) return NaN;
      canonical = trailing.length ? `${digits}.${trailing}` : digits;
    }
  }
  if (!/^\d+(\.\d+)?$/.test(canonical)) return NaN;
  const n = Number(sign + canonical);
  return Number.isFinite(n) ? n : NaN;
}
