// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import type { OrderBook } from '../dex/book';
import type { Asset, LedgerId } from '../dex/tx';
import { XAHAU_DEFAULT_PAIR, XRPL_DEFAULT_PAIR } from './ledger-tokens';

interface EdgeLevel {
  price?: number;
  size?: number;
}

interface EdgeMarket {
  ledger?: string;
  price?: number | null;
  pair?: { base?: string; quote?: string };
  book?: { bids?: EdgeLevel[]; asks?: EdgeLevel[] };
  tokens?: Array<{ code?: string; issuer?: string; price?: number | null }>;
}

const inflight = new Map<string, Promise<EdgeMarket | null>>();
const memory = new Map<string, { at: number; body: EdgeMarket }>();

async function loadEdge(ledger: LedgerId): Promise<EdgeMarket | null> {
  const origin = edgeQuoteOrigin();
  if (!origin || (ledger !== 'xrpl' && ledger !== 'xahau')) return null;
  const cached = memory.get(ledger);
  if (cached && Date.now() - cached.at < 15_000) return cached.body;
  const pending = inflight.get(ledger);
  if (pending) return pending;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 2500);
  const job = fetch(`${origin}/v1/market?ledger=${ledger}`, { signal: ctrl.signal })
    .then(async (res) => {
      if (!res.ok) return null;
      const body = await res.json() as EdgeMarket;
      if (body.ledger !== ledger) return null;
      memory.set(ledger, { at: Date.now(), body });
      return body;
    })
    .catch(() => null)
    .finally(() => {
      window.clearTimeout(timer);
      inflight.delete(ledger);
    });
  inflight.set(ledger, job);
  return job;
}

/** Origin of the edge quote Worker, no trailing slash. Empty until it is deployed. */
export function edgeQuoteOrigin(): string {
  try {
    const raw = localStorage.getItem('opencharts:edge-quote');
    if (raw !== null) {
      const value = raw.trim();
      if (!value || value === 'off') return '';
      return value.replace(/\/$/, '');
    }
  } catch {
    /* ignore */
  }
  const env = import.meta.env.VITE_EDGE_QUOTE;
  return typeof env === 'string' ? env.trim().replace(/\/$/, '') : '';
}

const RLUSD_ISSUER = 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De';
const EVR_ISSUER = 'rEvernodee8dJLaFsujS6q1EiXvZYmHXr8';

function isDefaultPair(ledger: LedgerId, base: Asset, quote: Asset): boolean {
  const code = quote.currency.toUpperCase();
  if (base.issuer) return false;
  if (ledger === 'xrpl') {
    return base.currency === 'XRP' && (code === 'RLUSD' || code.startsWith('524C555344') || quote.issuer === RLUSD_ISSUER);
  }
  return (base.currency === 'XAH' || base.currency === 'XRP') && (code === 'EVR' || quote.issuer === EVR_ISSUER);
}

function levels(rows: EdgeLevel[] | undefined): { price: number; size: number }[] {
  const out = [];
  for (const row of rows ?? []) {
    if (typeof row.price === 'number' && typeof row.size === 'number' && row.price > 0 && row.size > 0) {
      out.push({ price: row.price, size: row.size });
    }
  }
  return out;
}

/**
 * Default book from the edge cache. Null means the caller should use the ledger.
 * A missing Worker, a timeout, or a different pair all fall through.
 */
export async function edgeOrderBook(ledger: LedgerId, base: Asset, quote: Asset): Promise<OrderBook | null> {
  const body = await loadEdge(ledger);
  if (!body || !isDefaultPair(ledger, base, quote)) return null;
  const bids = levels(body.book?.bids);
  const asks = levels(body.book?.asks);
  if (!bids.length && !asks.length) return null;
  return { bids, asks, at: Date.now() };
}

/** First price for the default pair, from the same cached response as the book. */
export async function edgeDefaultTicker(ledger: LedgerId): Promise<{ id: string; last: number } | null> {
  const body = await loadEdge(ledger);
  if (!body || typeof body.price !== 'number' || !(body.price > 0)) return null;
  return { id: ledger === 'xahau' ? XAHAU_DEFAULT_PAIR.id : XRPL_DEFAULT_PAIR.id, last: body.price };
}
