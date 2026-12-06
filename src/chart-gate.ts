// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { fetchMemberCount, isSignedIn, onAuthChange, openAccountModal, resolveAuthGate } from './accounts';
import { enterChart, setEnterGuard } from './intro';
import { t } from './i18n';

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
    applyGate();
    openAccountModal();
    return false;
  });
  document.querySelector('#sign-gate-open')?.addEventListener('click', () => openAccountModal());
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
