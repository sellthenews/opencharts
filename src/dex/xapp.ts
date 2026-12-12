// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Xaman xApp detection. The running xApp session itself lives in xaman.ts,
 * on the vendored Xumm SDK.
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

/** Legal pages leave the xApp. The website still opens them in the overlay. */
const XAPP_LEGAL_URL: Record<string, string> = {
  support: 'https://swapwick.com/support/',
  privacy: 'https://swapwick.com/privacy.html',
  terms: 'https://swapwick.com/terms.html',
};

function legalKind(url: URL): keyof typeof XAPP_LEGAL_URL | null {
  if (url.pathname.endsWith('/privacy.html')) return 'privacy';
  if (url.pathname.endsWith('/terms.html')) return 'terms';
  if (url.pathname.endsWith('/support') || url.pathname.endsWith('/support/')) return 'support';
  return null;
}

function openLegalInBrowser(kind: string): void {
  const url = XAPP_LEGAL_URL[kind];
  if (!url) return;
  void import('./xaman').then(({ openXappBrowser }) => openXappBrowser(url));
}

const XAPP_TAB_KEY = 'opencharts:xapp-tab';
type XappPanel = 'trade' | 'chart' | 'tokens' | 'stars' | 'activity';

let tradeStarted = false;

/** The first paint is Trade. A later account hydrate must not pull the user off the tab they chose. */
function startOnTrade(): void {
  if (tradeStarted) return;
  tradeStarted = true;
  setXappPanel('trade');
  window.setTimeout(() => {
    if (!xappActive() || document.documentElement.dataset.xappTab !== 'trade') return;
    document.dispatchEvent(new CustomEvent('opencharts:xapp-background'));
  }, 700);
}

function clickControl(selector: string): void {
  document.querySelector<HTMLElement>(selector)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

function placeXappFrame(): void {
  const toolbar = document.querySelector<HTMLElement>('.toolbar');
  const tabs = document.querySelector<HTMLElement>('#xapp-tabs');
  const top = Math.ceil(toolbar?.getBoundingClientRect().height ?? 0);
  const bottom = Math.ceil(tabs?.getBoundingClientRect().height ?? 0);
  const root = document.documentElement;
  root.style.setProperty('--xapp-top', `${Math.max(0, top)}px`);
  if (bottom > 0) root.style.setProperty('--xapp-bottom', `${bottom}px`);
}

function activeScroller(panel: XappPanel): HTMLElement | null {
  const sel = panel === 'chart' ? '.chart-column' : panel === 'tokens' || panel === 'stars' ? '#side-watch' : '#dex-panel';
  return document.querySelector<HTMLElement>(sel);
}

function scrollXappTop(panel: XappPanel): void {
  const scroller = activeScroller(panel);
  if (scroller) scroller.scrollTop = 0;
  const workspace = document.querySelector<HTMLElement>('#workspace');
  if (workspace) workspace.scrollTop = 0;
  window.scrollTo(0, 0);
}

/** One xApp section at a time. The last choice is stored for the Xaman user store. */
export function setXappPanel(panel: XappPanel): void {
  document.documentElement.dataset.xappTab = panel;
  document.querySelectorAll<HTMLButtonElement>('#xapp-tabs [data-xapp-panel]').forEach((btn) => {
    const on = btn.dataset.xappPanel === panel;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  try {
    localStorage.setItem(XAPP_TAB_KEY, panel);
  } catch {
    /* ignore */
  }
  if (panel === 'trade') {
    clickControl('#side-tab-trade');
    clickControl('[data-dex-tab="trade"]');
  } else if (panel === 'tokens' || panel === 'stars') {
    clickControl('#side-tab-tokens');
    document.dispatchEvent(new CustomEvent('opencharts:list-mode', { detail: panel === 'stars' ? 'stars' : 'all' }));
  } else if (panel === 'activity') {
    clickControl('#side-tab-trade');
    clickControl('[data-dex-tab="account"]');
    document.dispatchEvent(new CustomEvent('opencharts:show-account', { detail: 'tokens' }));
  }
  placeXappFrame();
  requestAnimationFrame(() => {
    placeXappFrame();
    scrollXappTop(panel);
    if (panel === 'chart') window.dispatchEvent(new Event('opencharts-resize'));
  });
}

function liftFocusedField(): void {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  if (el.closest('#xaman-sign, #confirm-modal, #settings-menu, #more-pop')) return;
  window.setTimeout(() => {
    const vv = window.visualViewport;
    const rect = el.getBoundingClientRect();
    const bottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - 12;
    const top = (vv ? vv.offsetTop : 0) + 8;
    if (rect.bottom > bottom || rect.top < top) el.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, 60);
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
  document.querySelector('#xapp-chart-search')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    document.querySelector<HTMLButtonElement>('#pair-btn')?.click();
  });
  document.querySelector('#xapp-pair-search')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    document.querySelector<HTMLButtonElement>('#pair-btn')?.click();
  });
  root.classList.add('xapp');
  document.querySelector('#sheet-card')?.addEventListener('click', () => {
    if (document.documentElement.dataset.xappTab !== 'chart') return;
    document.querySelector<HTMLButtonElement>('#pair-btn')?.click();
  });
  const more = document.querySelector<HTMLElement>('#more-pop');
  if (more) document.body.append(more);
  root.dataset.theme = 'swapwick';
  document.querySelector('#xapp-tabs')?.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-xapp-panel]');
    const panel = btn?.dataset.xappPanel;
    if (panel === 'trade' || panel === 'chart' || panel === 'tokens' || panel === 'stars' || panel === 'activity') setXappPanel(panel);
  });
  document.addEventListener('opencharts:xapp-hydrated', () => {
    if (xappActive()) startOnTrade();
  });
  document.addEventListener('focusin', liftFocusedField);
  window.visualViewport?.addEventListener('resize', liftFocusedField);
  window.addEventListener('resize', placeXappFrame);
  startOnTrade();
  document.addEventListener('click', (ev) => {
    if (!xappActive()) return;
    const hit = (ev.target as HTMLElement).closest<HTMLElement>('[data-xapp-legal]');
    const kind = hit?.dataset.xappLegal;
    if (!kind) return;
    ev.preventDefault();
    openLegalInBrowser(kind);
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
      const kind = legalKind(url);
      if (kind) {
        ev.preventDefault();
        openLegalInBrowser(kind);
        return;
      }
      const sameHost = url.host === location.host;
      if (sameHost && link.target !== '_blank') return;
      ev.preventDefault();
      void import('./xaman').then(({ openXappBrowser }) => openXappBrowser(url.href));
    },
    true,
  );
}
