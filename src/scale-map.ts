// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/** Place a price between two scale prices. Logarithmic scales use log space. */
export function yForPrice(
  price: number,
  from: number,
  to: number,
  yFrom: number,
  yTo: number,
  logarithmic: boolean,
): number | null {
  if (![price, from, to, yFrom, yTo].every(Number.isFinite)) return null;
  if (logarithmic) {
    if (!(price > 0) || !(from > 0) || !(to > 0)) return null;
    const a = Math.log(from);
    const b = Math.log(to);
    if (a === b) return null;
    return yFrom + ((Math.log(price) - a) / (b - a)) * (yTo - yFrom);
  }
  const span = to - from;
  if (span === 0) return null;
  return yFrom + ((price - from) / span) * (yTo - yFrom);
}

/** Inverse of yForPrice. */
export function priceForY(
  y: number,
  from: number,
  to: number,
  yFrom: number,
  yTo: number,
  logarithmic: boolean,
): number | null {
  if (![y, from, to, yFrom, yTo].every(Number.isFinite) || yTo === yFrom) return null;
  const t = (y - yFrom) / (yTo - yFrom);
  if (logarithmic) {
    if (!(from > 0) || !(to > 0)) return null;
    const value = Math.exp(Math.log(from) + t * (Math.log(to) - Math.log(from)));
    return Number.isFinite(value) ? value : null;
  }
  return from + t * (to - from);
}
