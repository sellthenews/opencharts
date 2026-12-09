// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { fetchMemberCount, isSignedIn, onAuthChange, resolveAuthGate, signInWithPassword } from './accounts';
import { applyIntro, enterChart, onIntroChange, setEnterGuard, showHome } from './intro';
import { t } from './i18n';
import { xappActive } from './dex/xapp';

let accountsOn = false;

function locked(): boolean {
  return accountsOn && !isSignedIn();
}

function applyGate(): void {
  const on = locked();
  document.documentElement.classList.toggle('need-sign-in', on);
  const gate = document.querySelector<HTMLElement>('#sign-gate');
  const introOpen = document.documentElement.classList.contains('show-intro');
  if (gate) gate.hidden = !on || introOpen;
  const header = document.querySelector<HTMLElement>('#intro-open');
  if (header) header.textContent = on ? t('land.signIn') : t('land.openApp');
  for (const id of ['#intro-open-hero', '#intro-final']) {
    const btn = document.querySelector<HTMLElement>(id);
    if (!btn) continue;
    btn.textContent = on ? t('land.signIn') : t('land.openFree');
  }
}

function gateMessage(text: string): void {
  const el = document.querySelector<HTMLElement>('#gate-msg');
  if (!el) return;
  el.textContent = text;
  el.hidden = !text;
}

function urlForApp(): string {
  const params = new URLSearchParams(location.search);
  params.delete('home');
  const query = params.toString();
  return `${location.pathname}${query ? `?${query}` : ''}#app`;
}

async function paintMembers(): Promise<void> {
  const count = document.querySelector<HTMLElement>('#member-count');
  const sep = document.querySelector<HTMLElement>('#member-sep');
  const label = document.querySelector<HTMLElement>('#member-label');
  const n = await fetchMemberCount();
  if (!count || !sep || n === null) return;
  count.textContent = n.toLocaleString('en-US');
  count.hidden = false;
  sep.hidden = false;
  if (label) label.hidden = false;
}

export function initChartGate(): void {
  setEnterGuard(() => {
    if (!locked()) return true;
    if (!xappActive() && location.hash !== '#app') history.pushState(null, '', urlForApp());
    applyIntro(false);
    document.querySelector<HTMLElement>('#sign-gate-back')?.focus();
    return false;
  });
  onIntroChange(() => applyGate());
  document.querySelector('#sign-gate-back')?.addEventListener('click', () => showHome());
  document.querySelector('#sign-gate-home')?.addEventListener('click', () => showHome());
  document.querySelector('#account-home')?.addEventListener('click', () => showHome());
  document.querySelector('#gate-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const email = document.querySelector<HTMLInputElement>('#gate-email')?.value ?? '';
    const password = document.querySelector<HTMLInputElement>('#gate-password')?.value ?? '';
    gateMessage('');
    void signInWithPassword(email, password).then((err) => {
      if (err) gateMessage(err);
    });
  });
  for (const id of ['#gate-github', '#gate-google']) {
    document.querySelector<HTMLAnchorElement>(id)?.addEventListener('click', (ev) => {
      const href = (ev.currentTarget as HTMLAnchorElement).getAttribute('href');
      if (!href || href === '#') {
        ev.preventDefault();
        gateMessage(t('account.unavailable'));
      }
    });
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    const modal = document.querySelector<HTMLElement>('#account-modal');
    if (modal && !modal.hidden) return;
    const gate = document.querySelector<HTMLElement>('#sign-gate');
    if (!gate || gate.hidden) return;
    ev.preventDefault();
    showHome();
  });
  onAuthChange(() => {
    if (isSignedIn() && document.documentElement.classList.contains('need-sign-in')) enterChart();
    applyGate();
  });
  void resolveAuthGate().then((state) => {
    accountsOn = state === 'on';
    applyGate();
  });
  void paintMembers();
}
