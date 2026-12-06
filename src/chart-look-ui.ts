// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import {
  chartLookView,
  resetChartLook,
  saveChartLook,
  type ChartLookPatch,
  type ChartLookView,
} from './chart-look';

const listeners = new Set<() => void>();

export function onChartLook(cb: () => void): void {
  listeners.add(cb);
}

function emit(): void {
  listeners.forEach((cb) => cb());
}

export function refreshChartLookForm(): void {
  const root = document.querySelector<HTMLElement>('#chart-look');
  if (!root) return;
  const view = chartLookView();
  setSelect(root, 'look-bg-mode', view.bgMode);
  setColor(root, 'look-bg', view.bg);
  setColor(root, 'look-bg-top', view.bgTop);
  setColor(root, 'look-bg-bottom', view.bgBottom);
  setCheck(root, 'look-vert-on', view.vertOn);
  setColor(root, 'look-vert-color', view.vertColor);
  setRange(root, 'look-vert-opacity', view.vertOpacity);
  setSelect(root, 'look-vert-style', String(view.vertStyle));
  setCheck(root, 'look-horz-on', view.horzOn);
  setColor(root, 'look-horz-color', view.horzColor);
  setRange(root, 'look-horz-opacity', view.horzOpacity);
  setSelect(root, 'look-horz-style', String(view.horzStyle));
  setColor(root, 'look-cross-color', view.crossColor);
  setRange(root, 'look-cross-opacity', view.crossOpacity);
  setSelect(root, 'look-cross-style', String(view.crossStyle));
  setSelect(root, 'look-cross-width', String(view.crossWidth));
  setColor(root, 'look-scale-text', view.scaleText);
  setCheck(root, 'look-scale-lines', view.scaleLinesOn);
  setColor(root, 'look-scale-line', view.scaleLine);
  setColor(root, 'look-pane-line', view.paneLine);
  setColor(root, 'look-body-up', view.bodyUp);
  setColor(root, 'look-body-down', view.bodyDown);
  setCheck(root, 'look-border-on', view.borderOn);
  setColor(root, 'look-border-up', view.borderUp);
  setColor(root, 'look-border-down', view.borderDown);
  setCheck(root, 'look-wick-on', view.wickOn);
  setColor(root, 'look-wick-up', view.wickUp);
  setColor(root, 'look-wick-down', view.wickDown);
  setColor(root, 'look-price-line', view.priceLine);
  syncVisibility(root, view);
}

function field<T extends HTMLElement>(root: ParentNode, id: string): T | null {
  return root.querySelector<T>(`#${id}`);
}

function setColor(root: ParentNode, id: string, value: string): void {
  const el = field<HTMLInputElement>(root, id);
  if (el && el.value !== value) el.value = value;
}

function setCheck(root: ParentNode, id: string, value: boolean): void {
  const el = field<HTMLInputElement>(root, id);
  if (el) el.checked = value;
}

function setSelect(root: ParentNode, id: string, value: string): void {
  const el = field<HTMLSelectElement>(root, id);
  if (el && el.value !== value) el.value = value;
}

function setRange(root: ParentNode, id: string, value: number): void {
  const el = field<HTMLInputElement>(root, id);
  if (el) el.value = String(value);
  const label = root.querySelector<HTMLElement>(`[data-opacity-for="${id}"]`);
  if (label) label.textContent = `${Math.round(value)}%`;
}

function syncVisibility(root: ParentNode, view: ChartLookView): void {
  const gradient = view.bgMode === 'gradient';
  root.querySelectorAll<HTMLElement>('[data-for-bg]').forEach((el) => {
    el.hidden = el.dataset.forBg === 'gradient' ? !gradient : gradient;
  });
  root.querySelectorAll<HTMLElement>('[data-when]').forEach((el) => {
    const key = el.dataset.when;
    el.hidden = key === 'borderOn' ? !view.borderOn : key === 'wickOn' ? !view.wickOn : false;
  });
}

function closeSettings(): void {
  const menu = document.querySelector<HTMLElement>('#settings-menu');
  if (menu) menu.hidden = true;
  document.querySelector('#settings-btn')?.setAttribute('aria-expanded', 'false');
}

export function openChartLook(): void {
  const root = document.querySelector<HTMLElement>('#chart-look');
  if (!root) return;
  closeSettings();
  refreshChartLookForm();
  root.hidden = false;
  field<HTMLElement>(root, 'chart-look-title')?.focus();
}

export function closeChartLook(): void {
  const root = document.querySelector<HTMLElement>('#chart-look');
  if (root) root.hidden = true;
}

function applyPatch(patch: ChartLookPatch): void {
  saveChartLook(patch);
  emit();
}

function bindColor(id: string, key: keyof ChartLookPatch, boost?: 'vertOpacity' | 'horzOpacity' | 'crossOpacity'): void {
  const el = document.querySelector<HTMLInputElement>(`#${id}`);
  el?.addEventListener('input', () => {
    const patch: ChartLookPatch = { [key]: el.value } as ChartLookPatch;
    if (boost) {
      const current = chartLookView()[boost];
      if (current < 20) patch[boost] = 45;
    }
    applyPatch(patch);
  });
}

function bindCheck(id: string, key: keyof ChartLookPatch): void {
  const el = document.querySelector<HTMLInputElement>(`#${id}`);
  el?.addEventListener('change', () => applyPatch({ [key]: el.checked } as ChartLookPatch));
}

function bindRange(id: string, key: 'vertOpacity' | 'horzOpacity' | 'crossOpacity'): void {
  const el = document.querySelector<HTMLInputElement>(`#${id}`);
  el?.addEventListener('input', () => applyPatch({ [key]: Number(el.value) }));
}

function bindStyle(id: string, key: 'vertStyle' | 'horzStyle' | 'crossStyle'): void {
  const el = document.querySelector<HTMLSelectElement>(`#${id}`);
  el?.addEventListener('change', () => {
    const n = Number(el.value);
    if (n === 0 || n === 1 || n === 2) applyPatch({ [key]: n });
  });
}

function initChartLook(): void {
  const root = document.querySelector<HTMLElement>('#chart-look');
  if (!root || root.dataset.bound === '1') return;
  root.dataset.bound = '1';
  document.querySelector('#settings-chart-look')?.addEventListener('click', () => openChartLook());
  document.querySelector('#chart-look-close')?.addEventListener('click', () => closeChartLook());
  document.querySelector('#chart-look-reset')?.addEventListener('click', () => {
    resetChartLook();
    emit();
  });
  root.querySelector('[data-chart-look-dismiss]')?.addEventListener('click', () => closeChartLook());
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !root.hidden) closeChartLook();
  });

  const mode = document.querySelector<HTMLSelectElement>('#look-bg-mode');
  mode?.addEventListener('change', () => {
    if (mode.value === 'solid' || mode.value === 'gradient') applyPatch({ bgMode: mode.value });
  });
  bindColor('look-bg', 'bg');
  bindColor('look-bg-top', 'bgTop');
  bindColor('look-bg-bottom', 'bgBottom');
  bindCheck('look-vert-on', 'vertOn');
  bindColor('look-vert-color', 'vertColor', 'vertOpacity');
  bindRange('look-vert-opacity', 'vertOpacity');
  bindStyle('look-vert-style', 'vertStyle');
  bindCheck('look-horz-on', 'horzOn');
  bindColor('look-horz-color', 'horzColor', 'horzOpacity');
  bindRange('look-horz-opacity', 'horzOpacity');
  bindStyle('look-horz-style', 'horzStyle');
  bindColor('look-cross-color', 'crossColor', 'crossOpacity');
  bindRange('look-cross-opacity', 'crossOpacity');
  bindStyle('look-cross-style', 'crossStyle');
  const width = document.querySelector<HTMLSelectElement>('#look-cross-width');
  width?.addEventListener('change', () => {
    const n = Number(width.value);
    if (n === 1 || n === 2 || n === 3 || n === 4) applyPatch({ crossWidth: n });
  });
  bindColor('look-scale-text', 'scaleText');
  bindCheck('look-scale-lines', 'scaleLinesOn');
  bindColor('look-scale-line', 'scaleLine');
  bindColor('look-pane-line', 'paneLine');
  bindColor('look-body-up', 'bodyUp');
  bindColor('look-body-down', 'bodyDown');
  bindCheck('look-border-on', 'borderOn');
  bindColor('look-border-up', 'borderUp');
  bindColor('look-border-down', 'borderDown');
  bindCheck('look-wick-on', 'wickOn');
  bindColor('look-wick-up', 'wickUp');
  bindColor('look-wick-down', 'wickDown');
  bindColor('look-price-line', 'priceLine');
  refreshChartLookForm();
}

initChartLook();
