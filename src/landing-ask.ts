// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { getStocksProxyUrl } from './config';
import { t } from './i18n';

function reveal(): void {
  const nodes = document.querySelectorAll<HTMLElement>('.reveal');
  if (!nodes.length) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || typeof IntersectionObserver !== 'function') {
    nodes.forEach((node) => node.classList.add('is-in'));
    return;
  }
  const root = document.querySelector<HTMLElement>('.intro-scroll');
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      }
    },
    { root, threshold: 0.12 },
  );
  nodes.forEach((node) => io.observe(node));
}

function statusFor(code: number): string {
  if (code === 429) return t('land.askLater');
  if (code === 503 || code === 404) return t('land.askUnavailable');
  if (code === 400 || code === 413) return t('land.askInvalid');
  return t('land.askError');
}

export function initLandingAsk(): void {
  reveal();
  const form = document.querySelector<HTMLFormElement>('#feedback-form');
  const note = document.querySelector<HTMLElement>('#feedback-status');
  if (!form || !note) return;
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const data = new FormData(form);
    const message = String(data.get('message') ?? '').trim();
    const contact = String(data.get('contact') ?? '').trim();
    const category = String(data.get('category') ?? 'other');
    const website = String(data.get('website') ?? '');
    if (message.length < 8) {
      note.textContent = t('land.askInvalid');
      note.dataset.tone = 'bad';
      return;
    }
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (button) button.disabled = true;
    note.textContent = '';
    note.dataset.tone = '';
    const base = getStocksProxyUrl();
    const send = base
      ? fetch(`${base}/feedback`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, contact, category, website }),
        })
      : Promise.reject(new Error('no proxy'));
    void send
      .then(async (res) => {
        if (!res.ok) {
          note.textContent = statusFor(res.status);
          note.dataset.tone = 'bad';
          return;
        }
        form.reset();
        note.textContent = t('land.askSent');
        note.dataset.tone = 'ok';
      })
      .catch(() => {
        note.textContent = t('land.askError');
        note.dataset.tone = 'bad';
      })
      .finally(() => {
        if (button) button.disabled = false;
      });
  });
}
