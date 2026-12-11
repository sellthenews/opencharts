// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/** Default books and a short token list, cached at the edge for 20 seconds. */

const TTL = 20;
const RLUSD = '524C555344000000000000000000000000000000';
const RLUSD_ISSUER = 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De';
const EVR_ISSUER = 'rEvernodee8dJLaFsujS6q1EiXvZYmHXr8';

interface Spec {
  ledger: 'xrpl' | 'xahau';
  rpc: string;
  native: string;
  base: string;
  quote: string;
  quoteIssuer: string;
  quoteCurrency: string;
}

const BOOKS: Record<string, Spec> = {
  xrpl: {
    ledger: 'xrpl',
    rpc: 'https://xrplcluster.com/',
    native: 'XRP',
    base: 'XRP',
    quote: 'RLUSD',
    quoteIssuer: RLUSD_ISSUER,
    quoteCurrency: RLUSD,
  },
  xahau: {
    ledger: 'xahau',
    rpc: 'https://xahau.network/',
    native: 'XAH',
    base: 'XAH',
    quote: 'EVR',
    quoteIssuer: EVR_ISSUER,
    quoteCurrency: 'EVR',
  },
};

interface Level {
  price: number;
  size: number;
}

function amountOf(raw: unknown, native: string): { currency: string; value: number } | null {
  if (typeof raw === 'string') {
    const drops = Number(raw);
    if (!Number.isFinite(drops)) return null;
    return { currency: native, value: drops / 1_000_000 };
  }
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as { currency?: string; value?: string };
  const value = Number(row.value);
  if (!row.currency || !Number.isFinite(value)) return null;
  return { currency: row.currency, value };
}

function levels(offers: unknown[], spec: Spec, side: 'bid' | 'ask'): Level[] {
  const out: Level[] = [];
  for (const offer of offers) {
    const row = offer as { TakerGets?: unknown; TakerPays?: unknown; taker_gets_funded?: unknown; taker_pays_funded?: unknown };
    const gets = amountOf(row.taker_gets_funded ?? row.TakerGets, spec.native);
    const pays = amountOf(row.taker_pays_funded ?? row.TakerPays, spec.native);
    if (!gets || !pays || !(gets.value > 0) || !(pays.value > 0)) continue;
    const base = spec.native;
    const quote = spec.quoteCurrency;
    if (side === 'ask' && gets.currency === base && pays.currency === quote) out.push({ price: pays.value / gets.value, size: gets.value });
    else if (side === 'bid' && gets.currency === quote && pays.currency === base) out.push({ price: gets.value / pays.value, size: pays.value });
  }
  out.sort((a, b) => (side === 'ask' ? a.price - b.price : b.price - a.price));
  return out.slice(0, 20);
}

async function rpc(url: string, method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method, params: [params] }),
  });
  if (!res.ok) throw new Error(`${method} ${res.status}`);
  const body = await res.json() as { result?: Record<string, unknown> };
  if (!body.result) throw new Error(`${method} empty`);
  return body.result;
}

async function market(spec: Spec): Promise<Record<string, unknown>> {
  const base = { currency: spec.native };
  const quote = { currency: spec.quoteCurrency, issuer: spec.quoteIssuer };
  const [asksRaw, bidsRaw] = await Promise.all([
    rpc(spec.rpc, 'book_offers', { taker_gets: base, taker_pays: quote, limit: 20, ledger_index: 'validated' }),
    rpc(spec.rpc, 'book_offers', { taker_gets: quote, taker_pays: base, limit: 20, ledger_index: 'validated' }),
  ]);
  const asks = levels((asksRaw.offers as unknown[]) ?? [], spec, 'ask');
  const bids = levels((bidsRaw.offers as unknown[]) ?? [], spec, 'bid');
  const mid = asks[0] && bids[0] ? (asks[0].price + bids[0].price) / 2 : asks[0]?.price ?? bids[0]?.price ?? null;
  return {
    ledger: spec.ledger,
    pair: { base: spec.base, quote: spec.quote, quoteIssuer: spec.quoteIssuer },
    price: mid,
    book: { bids, asks },
    tokens: [
      { code: spec.base, price: 1 },
      { code: spec.quote, issuer: spec.quoteIssuer, price: mid },
    ],
    at: Date.now(),
  };
}

function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
      ...extra,
    },
  });
}

export default {
  async fetch(request: Request, env?: { CACHE_SECONDS?: string }): Promise<Response> {
    const ttl = Number(env?.CACHE_SECONDS) || TTL;
    if (request.method === 'OPTIONS') return json(null, 204);
    const url = new URL(request.url);
    if (!url.pathname.endsWith('/v1/market')) return json({ error: 'not found' }, 404);
    const ledger = url.searchParams.get('ledger') === 'xahau' ? 'xahau' : 'xrpl';
    const spec = BOOKS[ledger]!;
    const cache = caches.default;
    const key = new Request(`https://swapwick-edge.internal/v1/market?ledger=${ledger}`, { method: 'GET' });
    const hit = await cache.match(key);
    if (hit) return hit;
    try {
      const body = await market(spec);
      const res = json(body, 200, { 'cache-control': `public, max-age=${ttl}` });
      await cache.put(key, res.clone());
      return res;
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : 'ledger' }, 502);
    }
  },
};
