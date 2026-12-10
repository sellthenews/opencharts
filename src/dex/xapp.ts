// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Xaman xApp detection. The running xApp session itself lives in xaman.ts,
 * on the vendored Xumm SDK. Trades are never wrapped in an XRPL Batch.
 */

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
  document.querySelector('#xapp-privacy')?.addEventListener('click', () => {
    openLegalOverlay('Privacy', new URL('./privacy.html', location.href).href);
  });
  document.querySelector('#xapp-terms')?.addEventListener('click', () => {
    openLegalOverlay('Terms', new URL('./terms.html', location.href).href);
  });
  const support = 'https://x.com/swapwick';
  const supportLink = document.querySelector<HTMLAnchorElement>('#settings-support');
  if (supportLink) supportLink.href = support;
  document.querySelector('#xapp-support')?.addEventListener('click', () => {
    void import('./xaman').then(({ openXappBrowser }) => openXappBrowser(support));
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
