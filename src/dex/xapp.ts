// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Xaman xApp detection and the XRPL Batch (XLS-56) wrapper.
 * The running xApp session itself lives in xaman.ts, on the vendored Xumm SDK.
 */

import type { LedgerId, TxJson } from './tx';

/** Outer Batch flag: every inner transaction succeeds or the whole batch fails. */
export const BATCH_ALL_OR_NOTHING = 0x00010000;
/** Required on every transaction inside a Batch. */
export const INNER_BATCH_TXN = 0x40000000;

export interface XappGate {
  search: string;
  userAgent: string;
  /** True when the Xaman webview bridge is present. */
  webview?: boolean;
}

/** Xaman's `xAppStyle` query, mapped onto Swapwick themes. Royal uses dark so text stays readable. */
export function xappTheme(style: string | null | undefined): 'light' | 'dark' | 'dim' | null {
  switch ((style ?? '').toUpperCase()) {
    case 'LIGHT':
      return 'light';
    case 'DARK':
      return 'dark';
    case 'MOONLIGHT':
      return 'dim';
    case 'ROYAL':
      return 'dark';
    default:
      return null;
  }
}

/** True inside the Xaman xApp webview, the builder, or an explicit `?xapp=1` launch URL. */
export function detectXapp(gate: XappGate): boolean {
  const params = new URLSearchParams(gate.search.startsWith('?') ? gate.search.slice(1) : gate.search);
  if (params.get('xapp') === '1' || params.has('xAppToken')) return true;
  if (/xumm\/xapp|xAppBuilder|Xaman\/xapp/i.test(gate.userAgent)) return true;
  return gate.webview === true;
}

export function xappActive(): boolean {
  if (typeof window === 'undefined') return false;
  const view = window as Window & { ReactNativeWebView?: unknown };
  return detectXapp({
    search: window.location.search,
    userAgent: navigator.userAgent || '',
    webview: typeof view.ReactNativeWebView !== 'undefined',
  });
}

/**
 * Xaman submits arbitrary tx JSON (this app already sends AMM types the SDK list omits).
 * Batch is an XRPL mainnet amendment (BatchV1_1). Xahau stays on a second signature after the offer fills.
 */
export function batchSupported(kind: string | null, ledger: string): boolean {
  return ledger === 'xrpl' && kind === 'xaman';
}

function asInner(tx: TxJson, account: string): TxJson {
  const inner: TxJson = { ...tx, TransactionType: tx.TransactionType, Account: account };
  delete inner.LastLedgerSequence;
  delete inner.Sequence;
  delete inner.TxnSignature;
  delete inner.Signers;
  delete inner.NetworkID;
  inner.Flags = (Number(inner.Flags) || 0) | INNER_BATCH_TXN;
  inner.Fee = '0';
  inner.SigningPubKey = '';
  return inner;
}

/** All-or-nothing Batch. Inner transactions are unsigned and carry a zero fee. */
export function buildBatch(account: string, ledger: LedgerId, txs: TxJson[]): TxJson {
  if (txs.length < 2) throw new Error('A batch needs at least two transactions');
  const tx: TxJson = {
    TransactionType: 'Batch',
    Account: account,
    Flags: BATCH_ALL_OR_NOTHING,
    RawTransactions: txs.map((item) => ({ RawTransaction: asInner(item, account) })),
  };
  if (ledger === 'xahau') tx.NetworkID = 21337;
  return tx;
}

function openLegalOverlay(title: string, href: string): void {
  const root = document.querySelector<HTMLElement>('#legal-overlay');
  const frame = document.querySelector<HTMLIFrameElement>('#legal-overlay-frame');
  const label = document.querySelector('#legal-overlay-title');
  if (!root || !frame) return;
  if (label) label.textContent = title;
  frame.src = href;
  root.hidden = false;
}

const TABS = ['chart', 'markets', 'swap', 'pnl'] as const;
type XappTab = (typeof TABS)[number];

export function initXappChrome(): void {
  if (!xappActive()) return;
  const root = document.documentElement;
  root.classList.add('xapp');
  if (!root.dataset.theme) root.dataset.theme = 'dark';
  root.dataset.xappTab = 'chart';
  const nav = document.querySelector<HTMLElement>('#xapp-tabs');
  const paint = (tab: XappTab) => {
    root.dataset.xappTab = tab;
    nav?.querySelectorAll<HTMLButtonElement>('[data-xapp-tab]').forEach((btn) => {
      const on = btn.dataset.xappTab === tab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (tab === 'swap') {
      const dex = document.querySelector<HTMLElement>('#dex-panel');
      if (dex) dex.hidden = false;
      document.documentElement.dataset.mode = 'dex';
      document.querySelector<HTMLButtonElement>('[data-dex-tab="swap"]')?.click();
    }
    if (tab === 'pnl') {
      const panel = document.querySelector<HTMLElement>('#wallet-pnl');
      const body = document.querySelector<HTMLElement>('#wallet-pnl-body');
      const toggle = document.querySelector<HTMLButtonElement>('#wallet-pnl-toggle');
      panel?.classList.remove('is-collapsed');
      if (body) body.hidden = false;
      toggle?.setAttribute('aria-expanded', 'true');
    }
    if (tab === 'markets') {
      const app = document.querySelector<HTMLElement>('#app');
      if (app) app.dataset.sidebar = 'on';
    }
  };
  nav?.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-xapp-tab]');
    const tab = btn?.dataset.xappTab;
    if (tab === 'chart' || tab === 'markets' || tab === 'swap' || tab === 'pnl') paint(tab);
  });
  paint('chart');
  document.querySelector('#xapp-close')?.addEventListener('click', () => {
    void import('./xaman').then(({ closeXapp }) => closeXapp());
  });
  document.querySelector('#legal-overlay-close')?.addEventListener('click', () => {
    const root = document.querySelector<HTMLElement>('#legal-overlay');
    const frame = document.querySelector<HTMLIFrameElement>('#legal-overlay-frame');
    if (root) root.hidden = true;
    if (frame) frame.src = 'about:blank';
  });
  for (const [id, title, href] of [
    ['#settings-privacy', 'Privacy', './privacy.html'],
    ['#settings-terms', 'Terms', './terms.html'],
  ] as const) {
    document.querySelector(id)?.addEventListener('click', (ev) => {
      ev.preventDefault();
      openLegalOverlay(title, new URL(href, location.href).href);
    });
  }
  document.addEventListener(
    'click',
    (ev) => {
      if (!xappActive()) return;
      const link = (ev.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
      if (!link) return;
      let url: URL;
      try {
        url = new URL(link.href);
      } catch {
        return;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
      const sameHost = url.host === location.host;
      if (sameHost && (url.pathname.endsWith('/privacy.html') || url.pathname.endsWith('/terms.html'))) {
        ev.preventDefault();
        openLegalOverlay(url.pathname.endsWith('/terms.html') ? 'Terms' : 'Privacy', url.href);
        return;
      }
      if (sameHost && link.target !== '_blank') return;
      ev.preventDefault();
      void import('./xaman').then(({ openXappBrowser }) => openXappBrowser(url.href));
    },
    true,
  );
}
