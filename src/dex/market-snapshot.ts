// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import type { OrderBook } from './book';
import type { Asset } from './tx';
import type { DexPairRef } from '../sources/ledger-tokens';

interface Level {
  price: number;
  size: number;
}

interface BookRow {
  base: string;
  quote: string;
  baseIssuer?: string;
  quoteIssuer?: string;
  mid: number | null;
  bids: Level[];
  asks: Level[];
}

interface BookFile {
  books?: BookRow[];
}

let loading: Promise<BookFile | null> | null = null;

/** Start the snapshot download. Later book reads share this request. */
export function preloadBookSnapshot(): void {
  void loadFile();
}

function loadFile(): Promise<BookFile | null> {
  if (!loading) {
    loading = (async () => {
      try {
        const url = new URL('./book-snapshot.json', document.baseURI).href;
        const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(2500) });
        if (!res.ok) return null;
        return (await res.json()) as BookFile;
      } catch {
        return null;
      }
    })();
  }
  return loading;
}

function same(a: string, b: string): boolean {
  return a.toUpperCase() === b.toUpperCase();
}

function match(row: BookRow, base: string, quote: string, baseIssuer?: string, quoteIssuer?: string): boolean {
  const direct = same(row.base, base) && same(row.quote, quote) && (row.baseIssuer || '') === (baseIssuer || '') && (row.quoteIssuer || '') === (quoteIssuer || '');
  const flip = same(row.base, quote) && same(row.quote, base) && (row.baseIssuer || '') === (quoteIssuer || '') && (row.quoteIssuer || '') === (baseIssuer || '');
  return direct || flip;
}

/** Quote-per-base mid from the published book, before the chart's invert flag. */
export async function snapshotRawMid(pair: DexPairRef): Promise<number | null> {
  const file = await loadFile();
  const row = file?.books?.find((book) => match(book, pair.base, pair.quote, pair.baseIssuer, pair.quoteIssuer));
  return row?.mid != null && row.mid > 0 ? row.mid : null;
}

export async function snapshotOrderBook(base: Asset, quote: Asset): Promise<OrderBook | null> {
  const file = await loadFile();
  const row = file?.books?.find((book) => match(book, base.currency, quote.currency, base.issuer, quote.issuer));
  if (!row?.mid) return null;
  const flip = same(row.base, quote.currency) && same(row.quote, base.currency);
  const bids = (flip ? row.asks : row.bids).map((level) => ({ price: flip ? 1 / level.price : level.price, size: level.size }));
  const asks = (flip ? row.bids : row.asks).map((level) => ({ price: flip ? 1 / level.price : level.price, size: level.size }));
  if (!bids.length && !asks.length) return null;
  return { bids, asks, at: Date.now() };
}
