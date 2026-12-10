// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Xaman sign-in and signing. Swapwick never sees keys: it hands plain transaction
 * JSON to Xaman, the user checks and signs it in the Xaman app.
 *
 * Only the public API key is used (the OAuth2 client id, PKCE flow). It comes from the
 * build env `VITE_XAMAN_API_KEY` or from the Worker `/xaman/config`. Without it the
 * connect button stays disabled. An API secret is never needed or accepted here.
 */

import { getStocksProxyUrl } from '../config';
import type { LedgerId, TxJson } from './tx';
import { xappActive } from './xapp';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SDK_URL = `${import.meta.env?.BASE_URL ?? '/'}vendor/xumm-1.8.1.min.js`;

export interface XamanState {
  configured: boolean;
  account: string | null;
  busy: boolean;
}

export interface SignResult {
  signed: boolean;
  txid?: string;
  /** Ledger engine code from the Xaman payload websocket, such as tesSUCCESS. */
  engineResult?: string;
  network?: string;
}

function textField(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

/**
 * Decide a sign request from one websocket message. A signed payload stays open
 * until the message carries the engine result. Cancel, decline, and expiry close it.
 * Nothing here fetches the payload again.
 */
export function signOutcomeFromPayloadEvent(
  data: Record<string, unknown>,
  payload?: { response?: { txid?: string | null; dispatched_result?: string | null } } | null,
): SignResult | undefined {
  const response = payload?.response;
  const engine = textField(data.dispatched_result) || textField(response?.dispatched_result);
  const txid = textField(data.txid) || textField(response?.txid) || undefined;
  const reason = textField(data.reason);
  const declined = data.signed === false || data.expired === true || reason === 'DECLINED';
  if (declined) return { signed: false, txid, engineResult: engine || undefined };
  const signed = data.signed === true || reason === 'SIGNED';
  if (signed && engine) return { signed: true, txid, engineResult: engine };
  return undefined;
}

interface XummLike {
  on(event: string, fn: (...args: unknown[]) => void): void;
  off?(event: string, fn: (...args: unknown[]) => void): void;
  authorize(): Promise<unknown>;
  logout(): Promise<void>;
  user: {
    account: Promise<string | undefined>;
    networkType?: Promise<string | undefined>;
    networkId?: Promise<number | string | undefined>;
  };
  environment?: {
    ott?: Promise<XamanOtt | null>;
  };
  payload?: {
    create(body: unknown, returnErrors?: boolean): Promise<{ uuid?: string } | null>;
    get(uuid: string): Promise<{ response?: { txid?: string | null } } | null>;
    createAndSubscribe(
      body: unknown,
      cb: (ev: { data: Record<string, unknown> }) => unknown,
    ): Promise<{ created: { next: { always: string }; refs: { qr_png: string } }; resolved: Promise<unknown> }>;
  };
  xapp?: {
    openSignRequest(opts: { uuid: string }): Promise<unknown>;
    openBrowser(opts: { url: string }): Promise<unknown>;
    close?(payload?: unknown): Promise<unknown>;
  };
}

let apiKeyPromise: Promise<string | null> | null = null;
let sdk: XummLike | null = null;
const state: XamanState = { configured: false, account: null, busy: false };
const listeners = new Set<(s: XamanState) => void>();

function emit(): void {
  for (const fn of listeners) fn({ ...state });
}

export function onXamanChange(fn: (s: XamanState) => void): () => void {
  listeners.add(fn);
  fn({ ...state });
  return () => listeners.delete(fn);
}

export function xamanState(): XamanState {
  return { ...state };
}

/** Public API key only. Anything that does not look like a key is ignored. */
export function getXamanApiKey(): Promise<string | null> {
  if (apiKeyPromise) return apiKeyPromise;
  apiKeyPromise = (async () => {
    const fromBuild = String(import.meta.env?.VITE_XAMAN_API_KEY ?? '').trim();
    if (UUID_RE.test(fromBuild)) return fromBuild;
    const base = getStocksProxyUrl();
    if (!base) return null;
    try {
      const res = await fetch(`${base}/xaman/config`, { headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      const body = (await res.json()) as { apiKey?: unknown };
      return typeof body.apiKey === 'string' && UUID_RE.test(body.apiKey) ? body.apiKey : null;
    } catch {
      return null;
    }
  })();
  return apiKeyPromise;
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('Could not load the Xaman SDK'));
    document.head.appendChild(el);
  });
}

async function ensureSdk(): Promise<XummLike | null> {
  if (sdk) return sdk;
  const key = await getXamanApiKey();
  if (!key) return null;
  const w = window as unknown as { Xumm?: new (key: string) => XummLike };
  if (!w.Xumm) await loadScript(SDK_URL);
  if (!w.Xumm) return null;
  sdk = new w.Xumm(key);
  const refresh = async () => {
    state.account = (await sdk?.user.account) ?? null;
    emit();
  };
  sdk.on('success', () => void refresh());
  sdk.on('retrieved', () => void refresh());
  sdk.on('networkswitch', (...args: unknown[]) => {
    const data = (args[0] ?? {}) as Record<string, unknown>;
    const ledger = ledgerFromXamanNetwork(data.networkType ?? data.network ?? data.nodetype, data.networkId ?? data.networkid);
    if (ledger) publishXappLedger(ledger);
  });
  sdk.on('logout', () => {
    state.account = null;
    emit();
  });
  return sdk;
}

/** Check the key once at start; pick up a session kept from an earlier visit. */
export function inXapp(): boolean {
  return xappActive();
}

export function xappOtt(): string | null {
  if (typeof location === 'undefined') return null;
  const token = new URLSearchParams(location.search).get('xAppToken')?.trim() ?? '';
  return token || null;
}

export interface XamanOtt {
  account?: string;
  accountaccess?: string;
  nodetype?: string;
  networkid?: number;
  account_info?: { account?: string };
}

/** The OTT account is a login only when Xaman granted full access. */
export function accountFromXamanOtt(ott: XamanOtt | null | undefined): string | null {
  if (!ott || String(ott.accountaccess ?? '').toUpperCase() !== 'FULL') return null;
  const account = ott.account || ott.account_info?.account || '';
  return account || null;
}

/** The xApp OTT names the ledger. Xahau wins over a generic test network. */
export function ledgerFromXamanNetwork(nodetype: unknown, networkId: unknown): 'xrpl' | 'xahau' | null {
  const id = Number(networkId);
  if (id === 21337) return 'xahau';
  const name = String(nodetype ?? '').toUpperCase();
  if (name.includes('XAHAU')) return 'xahau';
  if (name.includes('MAINNET') || name.includes('XRPL') || name.includes('TESTNET') || name.includes('DEVNET')) return 'xrpl';
  return null;
}

let xappLedger: 'xrpl' | 'xahau' | null = null;
const ledgerListeners = new Set<(ledger: 'xrpl' | 'xahau') => void>();

export function onXappLedger(fn: (ledger: 'xrpl' | 'xahau') => void): () => void {
  ledgerListeners.add(fn);
  if (xappLedger) fn(xappLedger);
  return () => ledgerListeners.delete(fn);
}

function publishXappLedger(ledger: 'xrpl' | 'xahau'): void {
  xappLedger = ledger;
  for (const fn of ledgerListeners) fn(ledger);
}

export async function initXaman(): Promise<void> {
  const key = await getXamanApiKey();
  state.configured = Boolean(key);
  emit();
  const inside = inXapp() || Boolean(xappOtt());
  const note = document.querySelector<HTMLElement>('#xaman-config-note');
  if (!key) {
    if (note) {
      note.hidden = false;
      note.textContent = 'Xaman signing is not available yet. Charts and quotes stay open. Nothing is signed until signing is turned on.';
    }
    emit();
    return;
  }
  if (note) note.hidden = true;
  if (inside || localStorage.getItem('opencharts:xaman-used') === '1') {
    try {
      const ready = await ensureSdk();
      if (inside && ready) {
        const ott = await ready.environment?.ott?.catch(() => null) ?? null;
        state.account = accountFromXamanOtt(ott);
        const networkType = (await ready.user.networkType) ?? ott?.nodetype;
        const networkId = (await ready.user.networkId) ?? ott?.networkid;
        const ledger = ledgerFromXamanNetwork(networkType, networkId);
        if (ledger) publishXappLedger(ledger);
        const store = (ready as XummLike & { userstore?: { get: (key: string) => Promise<unknown>; set: (key: string, value: unknown) => Promise<unknown> } }).userstore;
        if (state.account && store) {
          const { hydrateXappState } = await import('./account-scope');
          await hydrateXappState(state.account, store);
        }
      }
    } catch {
      /* stays signed out; do not open a QR */
    }
    emit();
  }
}

/** XRPScan and other external links. Inside an xApp this opens Xaman's browser. */
function postXapp(command: string, extra?: Record<string, unknown>): void {
  const payload = JSON.stringify({ command, ...extra });
  const view = window as Window & { ReactNativeWebView?: { postMessage: (message: string) => void } };
  if (view.ReactNativeWebView?.postMessage) {
    view.ReactNativeWebView.postMessage(payload);
    return;
  }
  window.parent.postMessage(payload, '*');
}

export async function openXappBrowser(url: string): Promise<void> {
  if (inXapp()) {
    const ready = sdk ?? (await ensureSdk().catch(() => null));
    if (ready?.xapp) {
      await ready.xapp.openBrowser({ url });
      return;
    }
    postXapp('openBrowser', { url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** Leave the xApp. Does not push history, so the wallet back gesture still works. */
export function closeXapp(): void {
  const xapp = sdk?.xapp;
  if (xapp?.close) {
    void Promise.resolve(xapp.close()).catch(() => postXapp('close'));
    return;
  }
  postXapp('close');
}

export async function connectXaman(): Promise<void> {
  const s = await ensureSdk();
  if (!s) throw new Error('Xaman is not configured yet');
  state.busy = true;
  emit();
  try {
    if (inXapp()) {
      state.account = (await s.user.account) ?? null;
      return;
    }
    await s.authorize();
    localStorage.setItem('opencharts:xaman-used', '1');
    state.account = (await s.user.account) ?? null;
  } finally {
    state.busy = false;
    emit();
  }
}

/** Xaman API 711: this application's allowed transaction types do not include the payload. */
export function xamanTypeRejected(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /\berror code 711\b/i.test(message) || /\bkod błędu 711\b/i.test(message);
}

export async function disconnectXaman(): Promise<void> {
  await sdk?.logout();
  localStorage.removeItem('opencharts:xaman-used');
  state.account = null;
  emit();
}

/** Ask Xaman to sign. The forced network makes Xaman refuse to sign on the wrong ledger. */
async function signViaXapp(s: XummLike, ledger: LedgerId, tx: TxJson, instruction: string): Promise<SignResult> {
  if (!s.payload?.create || !s.xapp) throw new Error('Xaman xApp signing is not available');
  const created = await s.payload.create({
    txjson: tx,
    options: { force_network: ledger === 'xahau' ? 'XAHAU' : 'MAINNET' },
    custom_meta: { instruction: instruction.slice(0, 280) },
  }, true);
  const uuid = created?.uuid;
  if (!uuid) throw new Error('Xaman did not create a sign request');
  const outcome = new Promise<SignResult>((resolve) => {
    const onPayload = (...args: unknown[]) => {
      const data = (args[0] ?? {}) as Record<string, unknown>;
      if (typeof data.uuid === 'string' && data.uuid !== uuid) return;
      const result = signOutcomeFromPayloadEvent(data);
      if (!result) return;
      s.off?.('payload', onPayload);
      resolve(result);
    };
    s.on('payload', onPayload);
  });
  await s.xapp.openSignRequest({ uuid });
  return outcome;
}

/** Ask Xaman to sign. The forced network makes Xaman refuse to sign on the wrong ledger. */
export async function signWithXaman(ledger: LedgerId, tx: TxJson, instruction: string, onOpen?: (url: string, qr: string) => void): Promise<SignResult> {
  const s = await ensureSdk();
  if (!s?.payload) throw new Error('Xaman is not connected');
  if (inXapp()) return signViaXapp(s, ledger, tx, instruction);
  const sub = await s.payload.createAndSubscribe(
    {
      txjson: tx,
      options: { force_network: ledger === 'xahau' ? 'XAHAU' : 'MAINNET' },
      custom_meta: { instruction: instruction.slice(0, 280) },
    },
    (ev) => {
      const event = ev as {
        data: Record<string, unknown>;
        payload?: { response?: { txid?: string | null; dispatched_result?: string | null } };
      };
      return signOutcomeFromPayloadEvent(event.data, event.payload);
    },
  );
  onOpen?.(sub.created.next.always, sub.created.refs.qr_png);
  const done = (await sub.resolved) as SignResult | undefined;
  return { signed: Boolean(done?.signed), txid: done?.txid, engineResult: done?.engineResult };
}
