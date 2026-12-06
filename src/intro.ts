// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/** First view of the existing page. Same document, support modal, and i18n as the chart. */

import { LANGS, flagSvg, getLang, onLangChange, setLang, type LangId } from './i18n';

export const ENTERED_KEY = 'opencharts:entered';

export interface IntroGate {
  search: string;
  hash: string;
  entered: boolean;
  standalone: boolean;
  automated: boolean;
}

export function introShouldShow(gate: IntroGate): boolean {
  const hash = gate.hash || '';
  const params = new URLSearchParams(gate.search);
  if (hash === '#home' || hash === '#intro' || params.has('home')) return true;
  if (params.has('dex') || params.has('app') || hash === '#app' || hash.includes('account=')) return false;
  if (gate.automated || gate.standalone || gate.entered) return false;
  return true;
}

function isDeep(gate: IntroGate): boolean {
  const hash = gate.hash || '';
  const params = new URLSearchParams(gate.search);
  return params.has('dex') || params.has('app') || hash === '#app' || hash.includes('account=');
}

function readGate(): IntroGate {
  let entered = false;
  try {
    entered = localStorage.getItem(ENTERED_KEY) === '1';
  } catch {
    /* private mode */
  }
  const nav = navigator as Navigator & { standalone?: boolean };
  let standalone = nav.standalone === true;
  try {
    standalone = standalone || window.matchMedia('(display-mode: standalone)').matches;
  } catch {
    /* ignore */
  }
  return {
    search: location.search,
    hash: location.hash,
    entered,
    standalone,
    automated: navigator.webdriver === true,
  };
}

function rememberEntered(): void {
  try {
    localStorage.setItem(ENTERED_KEY, '1');
  } catch {
    /* ignore */
  }
}

function urlFor(hash: string): string {
  const params = new URLSearchParams(location.search);
  params.delete('home');
  const query = params.toString();
  return `${location.pathname}${query ? `?${query}` : ''}${hash}`;
}

const introListeners = new Set<() => void>();

export function onIntroChange(fn: () => void): void {
  introListeners.add(fn);
}

export function applyIntro(show: boolean): void {
  document.documentElement.classList.toggle('show-intro', show);
  const app = document.querySelector('#app');
  if (show) app?.setAttribute('inert', '');
  else app?.removeAttribute('inert');
  if (!show) window.dispatchEvent(new Event('opencharts-resize'));
  for (const fn of introListeners) fn();
}

export function showHome(): void {
  const modal = document.querySelector<HTMLElement>('#account-modal');
  if (modal) modal.hidden = true;
  const menu = document.querySelector<HTMLElement>('#settings-menu');
  if (menu) menu.hidden = true;
  document.querySelector('#settings-btn')?.setAttribute('aria-expanded', 'false');
  history.pushState(null, '', urlFor('#home'));
  applyIntro(true);
  document.querySelector<HTMLElement>('#intro-title')?.focus();
}

function closeIntroLang(): void {
  const menu = document.querySelector<HTMLElement>('#intro-lang-menu');
  const btn = document.querySelector<HTMLButtonElement>('#intro-lang-btn');
  if (menu) menu.hidden = true;
  btn?.setAttribute('aria-expanded', 'false');
}

function paintIntroLang(): void {
  const current = getLang();
  const btn = document.querySelector<HTMLButtonElement>('#intro-lang-btn');
  const flag = btn?.querySelector('.lang-flag');
  const meta = LANGS.find((l) => l.id === current);
  if (flag) flag.innerHTML = flagSvg(current);
  if (btn && meta) {
    btn.title = meta.native;
    btn.setAttribute('aria-label', meta.native);
  }
  document.querySelectorAll<HTMLElement>('#intro-lang-menu [data-lang]').forEach((el) => {
    const on = el.dataset.lang === current;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}

function fillIntroLang(): void {
  const menu = document.querySelector<HTMLElement>('#intro-lang-menu');
  if (!menu) return;
  const current = getLang();
  menu.innerHTML = LANGS.map(
    (l) =>
      `<button type="button" role="option" data-lang="${l.id}" aria-selected="${l.id === current ? 'true' : 'false'}" class="${l.id === current ? 'is-active' : ''}"><span class="lang-flag" aria-hidden="true">${flagSvg(l.id)}</span><span class="lang-name">${l.native}</span></button>`,
  ).join('');
  paintIntroLang();
}

let beforeEnter: (() => boolean) | null = null;

export function setEnterGuard(fn: () => boolean): void {
  beforeEnter = fn;
}

export function enterChart(): void {
  rememberEntered();
  history.pushState(null, '', urlFor('#app'));
  closeIntroLang();
  applyIntro(false);
}

function enterApp(): void {
  if (beforeEnter && !beforeEnter()) return;
  enterChart();
}

export function initIntro(): void {
  const root = document.querySelector('#intro');
  if (!root) return;
  fillIntroLang();
  const gate = readGate();
  const show = introShouldShow(gate);
  applyIntro(show);
  if (!show && !gate.automated && isDeep(gate)) rememberEntered();

  for (const id of ['#brand-home', '#settings-home']) {
    document.querySelector(id)?.addEventListener('click', () => showHome());
  }
  for (const id of ['#intro-open', '#intro-open-hero', '#intro-final']) {
    document.querySelector(id)?.addEventListener('click', () => enterApp());
  }
  const langBtn = document.querySelector<HTMLButtonElement>('#intro-lang-btn');
  const langMenu = document.querySelector<HTMLElement>('#intro-lang-menu');
  langBtn?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (!langMenu) return;
    const open = langMenu.hidden;
    langMenu.hidden = !open;
    langBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  langMenu?.addEventListener('click', (ev) => {
    const opt = (ev.target as HTMLElement).closest<HTMLElement>('[data-lang]');
    const id = opt?.dataset.lang;
    if (!id) return;
    setLang(id as LangId);
    closeIntroLang();
  });
  document.addEventListener('click', (ev) => {
    if (!langMenu || langMenu.hidden) return;
    const target = ev.target;
    if (target instanceof Node && (langMenu.contains(target) || langBtn?.contains(target))) return;
    closeIntroLang();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && langMenu && !langMenu.hidden) closeIntroLang();
  });
  onLangChange(() => {
    fillIntroLang();
  });
  window.addEventListener('popstate', () => applyIntro(introShouldShow(readGate())));
}
