// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Read-only Watch Wallet PnL. No keys. History comes from account_tx on a
 * public XRPL node. Cost basis is weighted average cost in XRP; the RLUSD
 * column is that cost times the current RLUSD-per-XRP price.
 */

import { ledgerRpc } from '../sources/ledger-rpc';
import { amountValue, getDexNetwork, rippleToUnix, type LedgerAmount } from '../sources/dex-networks';
import { CLASSIC_ADDRESS_RE, decodeXrplCurrency } from '../sources/ledger-tokens';

/** Public maker resting on the XRP/RLUSD book. Confirmed on the XRPScan API (active AccountRoot, OfferCreate history). Not a personal wallet. */
export const DEMO_WHALE_WALLET = 'rHW8GSv6qxsdu1cBqnzErLefVfbvSSSB5J';

export const WALLET_TX_CAP = 2000;
const PAGE_LIMIT = 200;
const CACHE_MS = 10 * 60 * 1000;
const CACHE_PREFIX = 'opencharts:wallet-tx:v1:';

const ALPHABET = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz';

export interface AssetRef {
  currency: string;
  /** Empty for native XRP. */
  issuer: string;
}

export interface TradeFill {
  time: number;
  hash: string;
  asset: AssetRef;
  side: 'buy' | 'sell';
  qty: number;
  counter: AssetRef;
  counterQty: number;
}

export interface TokenPrice {
  /** XRP paid per 1 token. Key is `currency.issuer`. */
  xrpPerToken: Record<string, number>;
  /** Current RLUSD per 1 XRP, used only as a view of the XRP cost. */
  rlusdPerXrp: number;
}

export interface Holding {
  currency: string;
  issuer: string;
  qty: number;
}

export interface ClosedMove {
  time: number;
  label: string;
  pnlXrp: number;
}

export interface AssetRow {
  currency: string;
  issuer: string;
  qty: number;
  avgEntryXrp: number;
  avgEntryRlusd: number;
  priceXrp: number;
  valueXrp: number;
  realizedXrp: number;
  unrealizedXrp: number;
  pnlXrp: number;
  pnlPct: number | null;
}

export interface WalletPnl {
  totalValueXrp: number;
  realizedXrp: number;
  unrealizedXrp: number;
  /** Null when the wallet has no closing sells in the loaded history. */
  winRate: number | null;
  best: ClosedMove[];
  worst: ClosedMove[];
  assets: AssetRow[];
}

export function assetKey(asset: AssetRef): string {
  return asset.issuer ? `${asset.currency}.${asset.issuer}` : asset.currency;
}

function decodeBase58(input: string): Uint8Array | null {
  const index = new Map([...ALPHABET].map((ch, i) => [ch, i]));
  const bytes = [0];
  for (const ch of input) {
    const digit = index.get(ch);
    if (digit === undefined) return null;
    let carry = digit;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i]! * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let zeros = 0;
  for (const ch of input) {
    if (ch === 'r') zeros += 1;
    else break;
  }
  const out = new Uint8Array(zeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) out[out.length - 1 - i] = bytes[i]!;
  return out;
}

/** Classic r-address: alphabet, length, and the 4-byte double-SHA256 checksum. */
export async function isClassicAddress(address: string): Promise<boolean> {
  if (!CLASSIC_ADDRESS_RE.test(address)) return false;
  const raw = decodeBase58(address);
  if (!raw || raw.length !== 25 || raw[0] !== 0) return false;
  const payload = raw.subarray(0, 21);
  const check = raw.subarray(21);
  const first = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  const second = new Uint8Array(await crypto.subtle.digest('SHA-256', first));
  return second[0] === check[0] && second[1] === check[1] && second[2] === check[2] && second[3] === check[3];
}

interface Leg {
  currency: string;
  issuer: string;
  delta: number;
}

function legsFromMeta(meta: { AffectedNodes?: unknown[] } | undefined, account: string, feeDrops: number, paidFee: boolean): Leg[] {
  const legs: Leg[] = [];
  let xrp = 0;
  let sawXrp = false;
  for (const node of meta?.AffectedNodes ?? []) {
    const wrap = node as Record<string, { LedgerEntryType?: string; FinalFields?: Record<string, unknown>; NewFields?: Record<string, unknown>; PreviousFields?: Record<string, unknown> }>;
    const kind = wrap.ModifiedNode ? 'Modified' : wrap.CreatedNode ? 'Created' : wrap.DeletedNode ? 'Deleted' : '';
    const body = wrap.ModifiedNode ?? wrap.CreatedNode ?? wrap.DeletedNode;
    if (!body || !kind) continue;
    const final = (body.FinalFields ?? body.NewFields ?? {}) as Record<string, unknown>;
    const prev = (body.PreviousFields ?? {}) as Record<string, unknown>;
    if (body.LedgerEntryType === 'AccountRoot' && (final.Account === account || prev.Account === account)) {
      const fin = typeof final.Balance === 'string' ? Number(final.Balance) : kind === 'Deleted' ? 0 : NaN;
      const pre = typeof prev.Balance === 'string' ? Number(prev.Balance) : 0;
      if (Number.isFinite(fin)) {
        xrp += (fin - pre) / 1_000_000;
        sawXrp = true;
      }
      continue;
    }
    if (body.LedgerEntryType !== 'RippleState') continue;
    const high = (final.HighLimit ?? prev.HighLimit ?? {}) as { issuer?: string; currency?: string };
    const low = (final.LowLimit ?? prev.LowLimit ?? {}) as { issuer?: string; currency?: string };
    if (high.issuer !== account && low.issuer !== account) continue;
    const finAmt = amountValue(final.Balance as LedgerAmount, 'XRP');
    const preAmt = prev.Balance != null ? amountValue(prev.Balance as LedgerAmount, 'XRP') : null;
    const fin = kind === 'Deleted' && !finAmt ? 0 : finAmt?.value ?? 0;
    const preV = preAmt?.value ?? 0;
    const deltaLow = fin - preV;
    const currency = decodeXrplCurrency(high.currency || low.currency || '');
    if (low.issuer === account && high.issuer) legs.push({ currency, issuer: high.issuer, delta: deltaLow });
    else if (high.issuer === account && low.issuer) legs.push({ currency, issuer: low.issuer, delta: -deltaLow });
  }
  if (sawXrp && paidFee) xrp += feeDrops / 1_000_000;
  if (sawXrp && Math.abs(xrp) > 1e-8) legs.push({ currency: 'XRP', issuer: '', delta: xrp });
  return legs.filter((leg) => Math.abs(leg.delta) > 1e-10);
}

/** OfferCreate, path Payment, and AMM swaps. A one-sided transfer is not a fill. */
export function fillsFromTransactions(transactions: unknown[], account: string): TradeFill[] {
  const fills: TradeFill[] = [];
  for (const raw of transactions) {
    const wrap = raw as {
      hash?: string;
      tx?: Record<string, unknown>;
      tx_json?: Record<string, unknown>;
      meta?: { TransactionResult?: string; AffectedNodes?: unknown[] };
    };
    const tx = wrap.tx_json ?? wrap.tx ?? {};
    const type = String(tx.TransactionType ?? '');
    if (!/^(OfferCreate|Payment|AMMDeposit|AMMWithdraw|AMMCreate)$/.test(type)) continue;
    if (String(wrap.meta?.TransactionResult ?? 'tesSUCCESS') !== 'tesSUCCESS') continue;
    const date = tx.date;
    if (typeof date !== 'number') continue;
    const fee = typeof tx.Fee === 'string' ? Number(tx.Fee) : 0;
    const legs = legsFromMeta(wrap.meta, account, Number.isFinite(fee) ? fee : 0, tx.Account === account);
    if (legs.length !== 2) continue;
    const pos = legs.find((leg) => leg.delta > 0);
    const neg = legs.find((leg) => leg.delta < 0);
    if (!pos || !neg) continue;
    const token = pos.currency === 'XRP' ? neg : pos;
    const counter = token === pos ? neg : pos;
    const side: 'buy' | 'sell' = token.delta > 0 ? 'buy' : 'sell';
    fills.push({
      time: rippleToUnix(date),
      hash: String(wrap.hash ?? tx.hash ?? ''),
      asset: { currency: token.currency, issuer: token.issuer },
      side,
      qty: Math.abs(token.delta),
      counter: { currency: counter.currency, issuer: counter.issuer },
      counterQty: Math.abs(counter.delta),
    });
  }
  fills.sort((a, b) => a.time - b.time || a.hash.localeCompare(b.hash));
  return fills;
}

function fillXrp(fill: TradeFill, prices: TokenPrice): number | null {
  if (fill.counter.currency === 'XRP' && !fill.counter.issuer) return fill.counterQty;
  const px = prices.xrpPerToken[assetKey(fill.counter)];
  if (px != null && px > 0 && Number.isFinite(px)) return fill.counterQty * px;
  return null;
}

export function computeWalletPnl(fills: TradeFill[], prices: TokenPrice, opts?: { xrpBalance?: number; holdings?: Holding[] }): WalletPnl {
  const byAsset = new Map<string, TradeFill[]>();
  for (const fill of fills) {
    const key = assetKey(fill.asset);
    const list = byAsset.get(key);
    if (list) list.push(fill);
    else byAsset.set(key, [fill]);
  }
  const holdingQty = new Map<string, number>();
  for (const h of opts?.holdings ?? []) {
    if (!(h.qty > 0)) continue;
    holdingQty.set(assetKey({ currency: h.currency, issuer: h.issuer }), h.qty);
  }
  const moves: ClosedMove[] = [];
  const assets: AssetRow[] = [];
  let wins = 0;
  let closes = 0;
  for (const [key, list] of byAsset) {
    let qty = 0;
    let cost = 0;
    let realized = 0;
    let bought = 0;
    const asset = list[0]!.asset;
    for (const fill of list) {
      const xrp = fillXrp(fill, prices);
      if (xrp == null) continue;
      if (fill.side === 'buy') {
        qty += fill.qty;
        cost += xrp;
        bought += xrp;
        continue;
      }
      const known = Math.min(fill.qty, qty);
      if (!(known > 0)) continue;
      const avg = cost / qty;
      const proceeds = xrp * (known / fill.qty);
      const basis = avg * known;
      const pnl = proceeds - basis;
      realized += pnl;
      bought += basis;
      closes += 1;
      if (pnl >= 0) wins += 1;
      moves.push({ time: fill.time, label: `Sell ${trimNum(known)} ${asset.currency}`, pnlXrp: pnl });
      qty -= known;
      cost -= basis;
      if (qty <= 1e-10) {
        qty = 0;
        cost = 0;
      }
    }
    const recon = qty;
    const avg = recon > 0 ? cost / recon : 0;
    const live = holdingQty.has(key) ? holdingQty.get(key)! : recon;
    const price = prices.xrpPerToken[key] ?? 0;
    const unrealized = avg > 0 && live > 0 && price > 0 ? (price - avg) * live : 0;
    const value = live > 0 && price > 0 ? live * price : 0;
    const pnl = realized + unrealized;
    const pnlPct = bought > 0 ? (pnl / bought) * 100 : null;
    if (live <= 1e-10 && Math.abs(realized) < 1e-12) continue;
    assets.push({
      currency: asset.currency,
      issuer: asset.issuer,
      qty: live,
      avgEntryXrp: avg,
      avgEntryRlusd: avg * (prices.rlusdPerXrp > 0 ? prices.rlusdPerXrp : 0),
      priceXrp: price,
      valueXrp: value,
      realizedXrp: realized,
      unrealizedXrp: unrealized,
      pnlXrp: pnl,
      pnlPct,
    });
  }
  assets.sort((a, b) => Math.abs(b.pnlXrp) - Math.abs(a.pnlXrp));
  const ranked = [...moves].sort((a, b) => b.pnlXrp - a.pnlXrp);
  const xrp = Number.isFinite(opts?.xrpBalance) ? Math.max(0, opts?.xrpBalance ?? 0) : 0;
  return {
    totalValueXrp: xrp + assets.reduce((sum, row) => sum + row.valueXrp, 0),
    realizedXrp: assets.reduce((sum, row) => sum + row.realizedXrp, 0),
    unrealizedXrp: assets.reduce((sum, row) => sum + row.unrealizedXrp, 0),
    winRate: closes > 0 ? wins / closes : null,
    best: ranked.filter((move) => move.pnlXrp > 0).slice(0, 3),
    worst: ranked.filter((move) => move.pnlXrp < 0).slice(-3).reverse(),
    assets,
  };
}

function trimNum(n: number): string {
  return Number(n.toPrecision(6)).toString();
}

export interface ChartMark {
  time: number;
  side: 'buy' | 'sell';
  price: number;
}

function same(a: AssetRef, b: AssetRef): boolean {
  if (a.currency === 'XRP' && b.currency === 'XRP' && !a.issuer && !b.issuer) return true;
  return a.currency === b.currency && a.issuer === b.issuer;
}

/** B/S marks and the average entry of `base` measured in `quote`, from direct swaps of that pair. */
export function pairTrades(fills: TradeFill[], base: AssetRef, quote: AssetRef): { marks: ChartMark[]; avgEntry: number | null } {
  let qty = 0;
  let cost = 0;
  const marks: ChartMark[] = [];
  for (const fill of fills) {
    let side: 'buy' | 'sell' | null = null;
    let quotePerBase = 0;
    if (same(fill.asset, base) && same(fill.counter, quote)) {
      side = fill.side;
      quotePerBase = fill.counterQty / fill.qty;
    } else if (same(fill.asset, quote) && same(fill.counter, base)) {
      side = fill.side === 'buy' ? 'sell' : 'buy';
      quotePerBase = fill.qty / fill.counterQty;
    } else continue;
    if (!(quotePerBase > 0) || !Number.isFinite(quotePerBase)) continue;
    const baseQty = same(fill.asset, base) ? fill.qty : fill.counterQty;
    marks.push({ time: fill.time, side: side!, price: quotePerBase });
    if (side === 'buy') {
      qty += baseQty;
      cost += baseQty * quotePerBase;
    } else if (qty > 0) {
      const known = Math.min(baseQty, qty);
      const avg = cost / qty;
      qty -= known;
      cost -= avg * known;
      if (qty <= 1e-10) {
        qty = 0;
        cost = 0;
      }
    }
  }
  return { marks, avgEntry: qty > 0 ? cost / qty : null };
}

export async function collectAccountTx(
  page: (marker: unknown | undefined) => Promise<{ transactions?: unknown[]; marker?: unknown }>,
  cap = WALLET_TX_CAP,
): Promise<{ txs: unknown[]; capped: boolean }> {
  const txs: unknown[] = [];
  let marker: unknown;
  let capped = false;
  for (let i = 0; i < 40 && txs.length < cap; i++) {
    const res = await page(marker);
    const batch = res.transactions ?? [];
    txs.push(...batch);
    if (!res.marker || batch.length === 0) break;
    marker = res.marker;
    if (txs.length >= cap) capped = true;
  }
  if (txs.length > cap) capped = true;
  return { txs: txs.slice(0, cap), capped };
}

interface CacheEntry {
  at: number;
  txs: unknown[];
  capped: boolean;
}

function cacheKey(account: string): string {
  return `${CACHE_PREFIX}${account}`;
}

async function idbStore(): Promise<IDBObjectStore | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 500);
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open('opencharts-wallet', 1);
    } catch {
      clearTimeout(timer);
      resolve(null);
      return;
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('tx')) req.result.createObjectStore('tx');
    };
    req.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      try {
        const db = req.result;
        const tx = db.transaction('tx', 'readwrite');
        resolve(tx.objectStore('tx'));
        tx.oncomplete = () => db.close();
        tx.onerror = () => db.close();
      } catch {
        resolve(null);
      }
    };
  });
}

async function readCache(account: string): Promise<CacheEntry | null> {
  try {
    const raw = localStorage.getItem(cacheKey(account));
    if (raw) {
      const parsed = JSON.parse(raw) as CacheEntry;
      if (parsed && Array.isArray(parsed.txs) && Date.now() - parsed.at < CACHE_MS) return parsed;
    }
  } catch {
    /* private mode */
  }
  if (typeof indexedDB === 'undefined') return null;
  const entry = await new Promise<CacheEntry | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), 500);
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open('opencharts-wallet', 1);
    } catch {
      clearTimeout(timer);
      resolve(null);
      return;
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('tx')) req.result.createObjectStore('tx');
    };
    req.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    req.onsuccess = () => {
      try {
        const db = req.result;
        const tx = db.transaction('tx', 'readonly');
        const get = tx.objectStore('tx').get(account);
        get.onsuccess = () => {
          clearTimeout(timer);
          resolve((get.result as CacheEntry | undefined) ?? null);
          db.close();
        };
        get.onerror = () => {
          clearTimeout(timer);
          resolve(null);
          db.close();
        };
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    };
  });
  if (!entry || !Array.isArray(entry.txs) || Date.now() - entry.at >= CACHE_MS) return null;
  return entry;
}

async function writeCache(account: string, entry: CacheEntry): Promise<void> {
  try {
    localStorage.setItem(cacheKey(account), JSON.stringify(entry));
  } catch {
    /* quota */
  }
  const store = await idbStore();
  if (!store) return;
  try {
    store.put(entry, account);
  } catch {
    /* ignore */
  }
}

export async function loadWalletTransactions(account: string): Promise<{ txs: unknown[]; capped: boolean; cached: boolean }> {
  const hit = await readCache(account);
  if (hit) return { txs: hit.txs, capped: hit.capped, cached: true };
  const network = getDexNetwork('xrpl');
  if (!network) throw new Error('XRPL network unavailable');
  const { txs, capped } = await collectAccountTx(async (marker) => {
    const params: Record<string, unknown> = {
      account,
      limit: PAGE_LIMIT,
      ledger_index_min: -1,
      ledger_index_max: -1,
      forward: false,
      binary: false,
    };
    if (marker) params.marker = marker;
    return ledgerRpc<{ transactions?: unknown[]; marker?: unknown }>(network, 'account_tx', params);
  });
  await writeCache(account, { at: Date.now(), txs, capped });
  return { txs, capped, cached: false };
}
