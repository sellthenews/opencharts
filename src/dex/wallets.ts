// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Wallet session. Xaman keeps its existing SDK. Crossmark and GemWallet are
 * the extensions' own page APIs (no npm SDK). WalletConnect stays off until
 * a project id is configured. Ledger needs the xrpl binary codec, which is
 * not bundled here.
 */

import { WALLETCONNECT_ENABLED } from '../config/wallets';
import { connectXaman, disconnectXaman, inXapp, onXamanChange, signWithXaman, xamanState } from './xaman';
import type { LedgerId, TxJson } from './tx';
import type { SignResult } from './xaman';

export type WalletKind = 'xaman' | 'crossmark' | 'gemwallet';

export interface WalletSession {
  kind: WalletKind | null;
  address: string | null;
  busy: boolean;
}

export interface WalletSignResult extends SignResult {
  engineResult?: string;
}

const session: WalletSession = { kind: null, address: null, busy: false };
const listeners = new Set<(s: WalletSession) => void>();

function emit(): void {
  for (const fn of listeners) fn({ ...session });
}

export function onWalletChange(fn: (s: WalletSession) => void): () => void {
  listeners.add(fn);
  fn({ ...session });
  return () => listeners.delete(fn);
}

export function walletSession(): WalletSession {
  return { ...session };
}

function remember(kind: WalletKind, address: string | null, fillWatch: boolean): void {
  session.kind = address ? kind : null;
  session.address = address;
  session.busy = false;
  emit();
  if (fillWatch && address) fillWatchWallet(address);
}

function fillWatchWallet(address: string): void {
  const input = document.querySelector<HTMLInputElement>('#watch-wallet-addr');
  if (!input) return;
  input.value = address;
  input.form?.requestSubmit();
}

let xappFilled = false;
onXamanChange((next) => {
  if (session.kind && session.kind !== 'xaman') return;
  if (next.account) {
    remember('xaman', next.account, false);
    if (inXapp() && !xappFilled) {
      xappFilled = true;
      fillWatchWallet(next.account);
    }
  } else if (session.kind === 'xaman') remember('xaman', null, false);
});

export async function connectWallet(kind: WalletKind): Promise<void> {
  session.busy = true;
  emit();
  try {
    if (kind === 'xaman') {
      await connectXaman();
      const account = xamanState().account;
      if (!account) throw new Error('Xaman did not return an address');
      remember('xaman', account, true);
      return;
    }
    if (kind === 'crossmark') {
      remember('crossmark', await connectCrossmark(), true);
      return;
    }
    remember('gemwallet', await connectGem(), true);
  } finally {
    session.busy = false;
    emit();
  }
}

export async function disconnectWallet(): Promise<void> {
  const kind = session.kind;
  if (kind === 'xaman') await disconnectXaman();
  session.kind = null;
  session.address = null;
  session.busy = false;
  emit();
}

export async function signWithWallet(ledger: LedgerId, tx: TxJson, instruction: string, onOpen?: (url: string, qr: string) => void): Promise<WalletSignResult> {
  const kind = session.kind;
  if (!kind || !session.address) throw new Error('Connect a wallet first');
  if (tx.Account && tx.Account !== session.address) tx.Account = session.address;
  if (kind === 'xaman') return signWithXaman(ledger, tx, instruction, onOpen);
  if (kind === 'crossmark') return signCrossmark(tx);
  return signGem(tx);
}

async function connectCrossmark(): Promise<string> {
  const sdk = crossmark();
  if (!sdk) throw new Error('Crossmark is not installed');
  const methods = sdk.methods ?? sdk;
  const signIn = methods.signInAndWait ?? sdk.signInAndWait;
  if (typeof signIn === 'function') {
    const body = await signIn.call(methods);
    const address = findAddress(body);
    if (address) return address;
  }
  const address = findAddress(sdk.session);
  if (address) return address;
  throw new Error('Crossmark did not return an address');
}

async function signCrossmark(tx: TxJson): Promise<WalletSignResult> {
  const sdk = crossmark();
  if (!sdk) throw new Error('Crossmark is not installed');
  const methods = sdk.methods ?? sdk;
  const submit = methods.signAndSubmitAndWait ?? methods.signAndSubmit ?? sdk.signAndSubmitAndWait;
  if (typeof submit !== 'function') throw new Error('Crossmark cannot submit from this page');
  const body = await submit.call(methods, tx);
  return { signed: true, txid: findHash(body) ?? undefined, engineResult: findEngine(body) ?? undefined };
}

async function connectGem(): Promise<string> {
  const installed = await gemCall('REQUEST_IS_INSTALLED/V3', undefined, 1500);
  const ready = Boolean((installed as { isInstalled?: boolean; result?: { isInstalled?: boolean } }).isInstalled || (installed as { result?: { isInstalled?: boolean } }).result?.isInstalled);
  if (!ready) throw new Error('GemWallet is not installed');
  (window as unknown as { gemWallet?: boolean }).gemWallet = true;
  const body = await gemCall('REQUEST_GET_ADDRESS/V3', {
    url: location.origin,
    title: document.title,
    favicon: '',
  });
  const address = findAddress(body);
  if (!address) throw new Error('GemWallet did not return an address');
  return address;
}

async function signGem(tx: TxJson): Promise<WalletSignResult> {
  const body = await gemCall('REQUEST_SUBMIT_TRANSACTION/V3', { transaction: tx }, 120_000);
  const hash = findHash(body);
  if (!hash) throw new Error('GemWallet did not return a transaction hash');
  return { signed: true, txid: hash, engineResult: findEngine(body) ?? undefined };
}

function crossmark(): CrossmarkLike | null {
  return (window as unknown as { crossmark?: CrossmarkLike }).crossmark ?? null;
}

interface CrossmarkMethods {
  signInAndWait?: () => Promise<unknown>;
  signAndSubmitAndWait?: (tx: TxJson) => Promise<unknown>;
  signAndSubmit?: (tx: TxJson) => Promise<unknown>;
}

interface CrossmarkLike extends CrossmarkMethods {
  session?: unknown;
  methods?: CrossmarkMethods;
}

function gemCall(type: string, payload: unknown, timeoutMs = 120_000): Promise<Record<string, unknown>> {
  const messageId = Date.now() + Math.random();
  window.postMessage(
    { source: 'GEM_WALLET_MSG_REQUEST', app: 'gem-wallet', type, payload, messageId, messagedId: messageId },
    window.location.origin,
  );
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage);
      reject(new Error('GemWallet did not answer'));
    }, timeoutMs);
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as { source?: string; messageId?: number; messagedId?: number; error?: unknown; result?: unknown };
      if (!data || data.source !== 'GEM_WALLET_MSG_RESPONSE') return;
      if (data.messageId !== messageId && data.messagedId !== messageId) return;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      if (data.error) reject(new Error(typeof data.error === 'string' ? data.error : 'GemWallet rejected the request'));
      else resolve(data as Record<string, unknown>);
    };
    window.addEventListener('message', onMessage);
  });
}

const ADDRESS_RE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const HASH_RE = /^[A-Fa-f0-9]{64}$/;

function findAddress(value: unknown, depth = 0): string | null {
  if (depth > 6 || value == null) return null;
  if (typeof value === 'string' && ADDRESS_RE.test(value)) return value;
  if (typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) {
      const found = findAddress(item, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function findHash(value: unknown, depth = 0): string | null {
  if (depth > 8 || value == null) return null;
  if (typeof value === 'string' && HASH_RE.test(value)) return value;
  if (typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) {
      const found = findHash(item, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function findEngine(value: unknown, depth = 0): string | null {
  if (depth > 8 || value == null || typeof value !== 'object') return null;
  const rec = value as Record<string, unknown>;
  for (const key of ['engine_result', 'TransactionResult']) {
    if (typeof rec[key] === 'string') return rec[key];
  }
  for (const item of Object.values(rec)) {
    const found = findEngine(item, depth + 1);
    if (found) return found;
  }
  return null;
}

export function initWalletMenu(): void {
  const btn = document.querySelector<HTMLButtonElement>('#connect-wallet-btn');
  const menu = document.querySelector<HTMLElement>('#connect-wallet-menu');
  const addr = document.querySelector<HTMLElement>('#connect-wallet-addr');
  const out = document.querySelector<HTMLButtonElement>('#connect-wallet-out');
  if (!btn || !menu || !addr || !out) return;
  const paint = (s: WalletSession) => {
    const on = Boolean(s.address);
    addr.textContent = on ? `${s.kind ?? ''} ${s.address!.slice(0, 6)}…${s.address!.slice(-4)}` : '';
    addr.hidden = !on;
    out.hidden = !on;
    btn.hidden = on;
    btn.disabled = s.busy;
    if (!on) menu.hidden = true;
  };
  const wc = menu.querySelector<HTMLButtonElement>('[data-wallet="walletconnect"]');
  if (wc) wc.disabled = !WALLETCONNECT_ENABLED;
  onWalletChange(paint);
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    menu.hidden = !menu.hidden;
    btn.setAttribute('aria-expanded', menu.hidden ? 'false' : 'true');
  });
  menu.addEventListener('click', (ev) => {
    const item = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-wallet]');
    if (!item || item.disabled) return;
    menu.hidden = true;
    const kind = item.dataset.wallet;
    if (kind !== 'xaman' && kind !== 'crossmark' && kind !== 'gemwallet') return;
    void connectWallet(kind).catch((err) => {
      addr.hidden = false;
      addr.textContent = err instanceof Error ? err.message : String(err);
    });
  });
  out.addEventListener('click', () => void disconnectWallet());
  document.addEventListener('click', (ev) => {
    if (menu.hidden) return;
    const target = ev.target;
    if (target instanceof Node && (menu.contains(target) || btn.contains(target))) return;
    menu.hidden = true;
  });
}
