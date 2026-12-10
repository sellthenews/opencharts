// Same-origin snapshots so the page can paint before the Worker or a ledger round trip.
// GitHub Actions runs this. The browser never waits on a cold Worker for the first list or price.

import { readFile, writeFile } from 'node:fs/promises';

const UA = 'Swapwick/1.0 (+https://swapwick.com)';
const NODES = ['https://honeycluster.io/', 'https://xrpl.ws/', 'https://xrplcluster.com/'];
const RLUSD = 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De';
const SOLO = 'rsoLo2S1kiGeCcn6hCUXVrCpGMWLrRrLZz';
const PHNIX = 'rDFXbW2ZZCG5WgPtqwNiA2xZokLMm9ivmN';

function decodeCurrency(code) {
  if (!/^[0-9A-Fa-f]{40}$/.test(code)) return code;
  let text = '';
  for (let i = 0; i < code.length; i += 2) {
    const n = Number.parseInt(code.slice(i, i + 2), 16);
    if (n) text += String.fromCharCode(n);
  }
  return text && /^[A-Za-z0-9]{1,20}$/.test(text) ? text : code;
}

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function rpc(method, params) {
  let last = 'no node';
  for (const url of NODES) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
        body: JSON.stringify({ method, params: [params] }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        last = `HTTP ${res.status}`;
        continue;
      }
      const body = await res.json();
      if (body?.result?.status === 'error' || body?.result?.error) {
        last = String(body.result.error || body.result.error_message);
        continue;
      }
      return body.result;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(last);
}

function amount(raw) {
  if (raw == null) return null;
  if (typeof raw === 'string') return { currency: 'XRP', value: Number(raw) / 1e6 };
  const value = Number(raw.value);
  if (!Number.isFinite(value)) return null;
  return { currency: decodeCurrency(String(raw.currency || '')), issuer: raw.issuer ? String(raw.issuer) : '', value };
}

function encodeCurrency(code) {
  if (code === 'XRP') return 'XRP';
  if (/^[A-Za-z0-9]{3}$/.test(code)) return code.toUpperCase();
  if (/^[0-9A-Fa-f]{40}$/.test(code)) return code.toUpperCase();
  let hex = '';
  for (const b of new TextEncoder().encode(code)) hex += b.toString(16).padStart(2, '0');
  return (hex + '00'.repeat(20)).slice(0, 40).toUpperCase();
}

function spec(currency, issuer) {
  if (currency === 'XRP') return { currency: 'XRP' };
  return { currency: encodeCurrency(currency), issuer };
}

function priceOf(offer, base, quote) {
  const gets = amount(offer.TakerGets);
  const pays = amount(offer.TakerPays);
  if (!gets || !pays || !(gets.value > 0) || !(pays.value > 0)) return null;
  if (gets.currency === base && pays.currency === quote) return { price: pays.value / gets.value, size: gets.value };
  if (gets.currency === quote && pays.currency === base) return { price: gets.value / pays.value, size: pays.value };
  return null;
}

async function oneSide(takerGets, takerPays, base, quote) {
  const result = await rpc('book_offers', { taker_gets: takerGets, taker_pays: takerPays, limit: 8, ledger_index: 'validated' });
  const levels = [];
  for (const offer of result?.offers ?? []) {
    const row = priceOf(offer, base, quote);
    if (row && row.price > 0) levels.push({ price: row.price, size: row.size });
    if (levels.length >= 8) break;
  }
  return levels;
}

async function bookFor(base, quote, baseIssuer, quoteIssuer) {
  const b = spec(base, baseIssuer);
  const q = spec(quote, quoteIssuer);
  const [asks, bids] = await Promise.all([
    oneSide(b, q, base, quote),
    oneSide(q, b, base, quote),
  ]);
  asks.sort((a, c) => a.price - c.price);
  bids.sort((a, c) => c.price - a.price);
  const ask = asks[0]?.price ?? null;
  const bid = bids[0]?.price ?? null;
  const mid = bid != null && ask != null ? (bid + ask) / 2 : bid ?? ask;
  return {
    base,
    quote,
    baseIssuer: baseIssuer || undefined,
    quoteIssuer: quoteIssuer || undefined,
    mid,
    bids,
    asks,
  };
}

const meta = await getJson('https://s1.xrplmeta.org/tokens?limit=400&sort_by=volume_24h');
let rank = [];
try {
  rank = JSON.parse(await readFile('public/amm-rank.json', 'utf8')).tokens ?? [];
} catch {
  rank = [];
}
const amm = new Map(rank.map((row) => [`${decodeCurrency(row.currency).toUpperCase()}:${row.issuer}`, Number(row.ammXrp) || 0]));
const rankVolume = new Map(rank.map((row) => [`${decodeCurrency(row.currency).toUpperCase()}:${row.issuer}`, Number(row.volumeXrp) || 0]));
const tokens = [];
for (const row of meta.tokens ?? []) {
  const currency = String(row.currency ?? '');
  const issuer = String(row.issuer ?? '');
  if (!currency || !issuer) continue;
  const code = decodeCurrency(currency);
  const name = row.meta?.token?.name;
  const icon = row.meta?.token?.icon;
  const metaVolume = Number(row.metrics?.volume_24h);
  const key = `${code.toUpperCase()}:${issuer}`;
  const rankedVolume = rankVolume.get(key) ?? 0;
  const volume = rankedVolume > 0 ? rankedVolume : Number.isFinite(metaVolume) ? metaVolume : 0;
  tokens.push({
    currency,
    issuer,
    code,
    name: typeof name === 'string' && name.trim() ? name.trim() : null,
    icon: typeof icon === 'string' && icon.startsWith('https://') ? icon : null,
    volume,
    ammXrp: amm.get(key) ?? 0,
  });
}
const byVolume = [...tokens].sort((a, b) => b.volume - a.volume || b.ammXrp - a.ammXrp || a.code.localeCompare(b.code));
const lead = byVolume.filter((row) => row.volume > 0).slice(0, 20);
const leadKeys = new Set(lead.map((row) => `${row.code.toUpperCase()}:${row.issuer}`));
const rest = tokens
  .filter((row) => !leadKeys.has(`${row.code.toUpperCase()}:${row.issuer}`))
  .sort((a, b) => {
    const aHas = a.ammXrp > 0;
    const bHas = b.ammXrp > 0;
    if (aHas !== bHas) return aHas ? -1 : 1;
    return b.ammXrp - a.ammXrp || b.volume - a.volume || a.code.localeCompare(b.code);
  });
tokens.length = 0;
tokens.push(...lead, ...rest);
const tokenFile = { updatedAt: new Date().toISOString(), tokens: tokens.slice(0, 400) };
await writeFile('public/token-snapshot.json', `${JSON.stringify(tokenFile)}\n`);

const wanted = [
  { base: 'XRP', quote: 'RLUSD', quoteIssuer: RLUSD },
  { base: 'SOLO', quote: 'XRP', baseIssuer: SOLO },
  { base: 'PHNIX', quote: 'XRP', baseIssuer: PHNIX },
];
const seen = new Set(wanted.map((row) => `${row.base}:${row.baseIssuer || ''}/${row.quote}:${row.quoteIssuer || ''}`));
for (const row of rank) {
  if (wanted.length >= 12) break;
  const code = decodeCurrency(row.currency);
  if (code === 'XRP' || code === 'RLUSD' || code === 'SOLO' || code === 'PHNIX') continue;
  const key = `${code}:${row.issuer}/XRP:`;
  if (seen.has(key)) continue;
  seen.add(key);
  wanted.push({ base: code, quote: 'XRP', baseIssuer: row.issuer });
}
const books = [];
for (const row of wanted) {
  try {
    const book = await bookFor(row.base, row.quote, row.baseIssuer, row.quoteIssuer);
    if (book.mid != null) books.push(book);
    console.log('book', row.base, row.quote, book.mid);
  } catch (err) {
    console.error('book failed', row.base, err instanceof Error ? err.message : err);
  }
}
await writeFile('public/book-snapshot.json', `${JSON.stringify({ updatedAt: new Date().toISOString(), books })}\n`);
console.log(`token snapshot ${tokenFile.tokens.length}, books ${books.length}`);
