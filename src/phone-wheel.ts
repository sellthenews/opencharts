// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

const ITEM = 22;

export interface WheelEntry {
  id: string;
  label: string;
  aria: string;
}

const picks = new WeakMap<HTMLElement, (id: string) => void>();
const locks = new WeakMap<HTMLElement, number>();

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

function buttonsOf(root: HTMLElement): HTMLButtonElement[] {
  return [...root.querySelectorAll<HTMLButtonElement>('.phone-wheel-item')];
}

function indexOf(root: HTMLElement): number {
  const buttons = buttonsOf(root);
  if (!buttons.length) return 0;
  return Math.max(0, Math.min(buttons.length - 1, Math.round(root.scrollTop / ITEM)));
}

function mark(root: HTMLElement): void {
  const current = indexOf(root);
  buttonsOf(root).forEach((btn, i) => {
    const on = i === current;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}

function settle(root: HTMLElement): void {
  if ((locks.get(root) ?? 0) > 0) return;
  const btn = buttonsOf(root)[indexOf(root)];
  mark(root);
  const id = btn?.dataset.wheelId;
  if (!id || id === root.dataset.wheelSelected) return;
  root.dataset.wheelSelected = id;
  picks.get(root)?.(id);
}

function bind(root: HTMLElement): void {
  if (root.dataset.wheelBound === '1') return;
  root.dataset.wheelBound = '1';
  let timer = 0;
  root.addEventListener(
    'scroll',
    () => {
      mark(root);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => settle(root), 90);
    },
    { passive: true },
  );
  root.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('.phone-wheel-item');
    if (!btn || !root.contains(btn)) return;
    const idx = buttonsOf(root).indexOf(btn);
    if (idx < 0) return;
    root.scrollTo({ top: idx * ITEM, behavior: 'smooth' });
    const id = btn.dataset.wheelId;
    if (!id || id === root.dataset.wheelSelected) return;
    root.dataset.wheelSelected = id;
    mark(root);
    picks.get(root)?.(id);
  });
}

function hold(root: HTMLElement): void {
  locks.set(root, (locks.get(root) ?? 0) + 1);
  window.setTimeout(() => locks.set(root, Math.max(0, (locks.get(root) ?? 1) - 1)), 140);
}

/** Vertical snap wheel. Swipes stay inside the scroller. */
export function paintPhoneWheel(root: HTMLElement, items: WheelEntry[], selectedId: string, onPick: (id: string) => void): void {
  picks.set(root, onPick);
  bind(root);
  const sig = items.map((item) => `${item.id}\u0000${item.label}\u0000${item.aria}`).join('\n');
  const idx = Math.max(0, items.findIndex((item) => item.id === selectedId));
  const selected = items[idx]?.id ?? '';
  if (root.dataset.wheelSig !== sig) {
    root.dataset.wheelSig = sig;
    root.innerHTML = `<div class="phone-wheel-pad" aria-hidden="true"></div>${items
      .map(
        (item) =>
          `<button type="button" class="phone-wheel-item" role="option" data-wheel-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(item.aria)}">${escapeHtml(item.label)}</button>`,
      )
      .join('')}<div class="phone-wheel-pad" aria-hidden="true"></div>`;
  }
  root.dataset.wheelSelected = selected;
  const top = (items.length ? idx : 0) * ITEM;
  if (Math.abs(root.scrollTop - top) > 1) {
    hold(root);
    root.scrollTop = top;
  }
  mark(root);
}
