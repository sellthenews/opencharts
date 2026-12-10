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

/** Xaman's `xAppStyle` is ignored. Swapwick has one theme. */
export function xappTheme(_style: string | null | undefined): null {
  return null;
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
 * One signature for the trade and the Swapwick fee. The caller lists the trade
 * first and the fee Payment second. tfAllOrNothing rolls the trade back when
 * the fee does not succeed.
 */
export function batchSupported(kind: string | null, ledger: string): boolean {
  return ledger === 'xrpl' && kind === 'xaman';
}

/** Problems that would make Xaman or the ledger reject this Batch. Empty means it can be offered for signature. */
export function batchPayloadErrors(tx: TxJson): string[] {
  const errors: string[] = [];
  if (tx.TransactionType !== 'Batch') errors.push('TransactionType must be Batch');
  if (typeof tx.Account !== 'string' || tx.Account.length === 0) errors.push('Batch is missing Account');
  if (Number(tx.Flags) !== 65536) errors.push('Batch Flags must be 65536');
  const ticket = tx.TicketSequence == null ? null : Number(tx.TicketSequence);
  const seq = Number(tx.Sequence);
  const ticketed = ticket != null;
  if (ticketed) {
    if (seq !== 0) errors.push('A ticketed Batch must set Sequence to 0');
    if (!(Number.isInteger(ticket) && ticket > 0)) errors.push('TicketSequence must be greater than zero');
  } else if (!(Number.isInteger(seq) && seq > 0)) {
    errors.push('Batch is missing Sequence');
  }
  const raw = tx.RawTransactions;
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 8) {
    errors.push('Batch must contain 2 to 8 inner transactions');
    return errors;
  }
  raw.forEach((item, index) => {
    const inner = (item as { RawTransaction?: Record<string, unknown> } | null)?.RawTransaction;
    const label = `Inner ${index + 1}`;
    if (!inner) {
      errors.push(`${label} is missing RawTransaction`);
      return;
    }
    if (inner.Fee !== '0') errors.push(`${label} Fee must be the string "0"`);
    if (inner.SigningPubKey !== '') errors.push(`${label} SigningPubKey must be an empty string`);
    if ((Number(inner.Flags) & 1073741824) === 0) errors.push(`${label} Flags must include 1073741824`);
    const innerSeq = Number(inner.Sequence);
    if (!ticketed && innerSeq !== seq + 1 + index) errors.push(`${label} Sequence must be ${seq + 1 + index}`);
    else if (ticketed && !(Number.isInteger(innerSeq) && innerSeq > 0)) errors.push(`${label} Sequence must be greater than zero`);
  });
  return errors;
}

/**
 * Outer network fee in drops: 2× the base fee plus one base fee per inner
 * transaction. Inner Fee fields stay "0"; their cost is paid on the outer
 * transaction. Base 10 and two inners is 40 drops, matching the ledger example.
 */
export function batchOuterFeeDrops(baseDrops: number, innerCount: number): number {
  const base = Number.isFinite(baseDrops) && baseDrops > 0 ? Math.round(baseDrops) : 10;
  const inners = Number.isFinite(innerCount) && innerCount > 0 ? Math.round(innerCount) : 0;
  return base * 2 + base * inners;
}

function asInner(tx: TxJson, account: string, sequence?: number): TxJson {
  const inner: TxJson = { ...tx, TransactionType: tx.TransactionType, Account: account };
  delete inner.LastLedgerSequence;
  delete inner.TxnSignature;
  delete inner.Signers;
  delete inner.NetworkID;
  delete inner.TicketSequence;
  inner.Flags = (Number(inner.Flags) || 0) | INNER_BATCH_TXN;
  inner.Fee = '0';
  inner.SigningPubKey = '';
  if (sequence != null && sequence > 0) inner.Sequence = sequence;
  else delete inner.Sequence;
  return inner;
}

/**
 * All-or-nothing Batch. `txs` keeps the caller's order (trade, then fee).
 * When `sequence` is the account's next sequence, the outer transaction uses
 * it and each inner transaction uses the following numbers.
 */
export function buildBatch(account: string, ledger: LedgerId, txs: TxJson[], sequence?: number, baseFeeDrops = 10, ticket?: number): TxJson {
  if (ledger !== 'xrpl') throw new Error('Batch exists only on XRPL');
  if (!account) throw new Error('Batch is missing Account');
  if (txs.length < 2 || txs.length > 8) throw new Error('A batch needs two to eight transactions');
  const ticketed = ticket != null && ticket > 0;
  if (!ticketed && !(sequence != null && Number.isInteger(sequence) && sequence > 0)) throw new Error('Batch is missing Sequence');
  const outerSeq = ticketed ? 0 : sequence!;
  const innerStart = ticketed ? (sequence != null && sequence > 0 ? sequence : 1) : outerSeq;
  const tx: TxJson = {
    TransactionType: 'Batch',
    Account: account,
    Flags: BATCH_ALL_OR_NOTHING,
    Sequence: outerSeq,
    Fee: String(batchOuterFeeDrops(baseFeeDrops, txs.length)),
    RawTransactions: txs.map((item, index) => ({
      RawTransaction: asInner(item, account, innerStart + 1 + index),
    })),
  };
  if (ticketed) tx.TicketSequence = ticket;
  const problems = batchPayloadErrors(tx);
  if (problems.length) throw new Error(problems.join('; '));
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

export function initXappChrome(): void {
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
  if (!xappActive()) return;
  const root = document.documentElement;
  root.classList.add('xapp');
  root.dataset.theme = 'swapwick';
  root.dataset.xappTab = 'chart';
  root.dataset.dock = 'market';
  document.querySelector('#xapp-close')?.addEventListener('click', () => {
    void import('./xaman').then(({ closeXapp }) => closeXapp());
  });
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
