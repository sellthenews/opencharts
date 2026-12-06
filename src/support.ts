// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import {
  SUPPORT_CONFIG,
  supportAddress,
  supportLink,
  supportProgress,
  supportTag,
  xamanPayUrl,
} from './config/support';
import { t } from './i18n';

export const SUPPORT_XRP_ADDRESS = supportAddress(SUPPORT_CONFIG);
export const SUPPORT_RLUSD_ISSUER = 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De';
export const SUPPORT_RLUSD_CURRENCY = '524C555344000000000000000000000000000000';
/** The QR drawn in the page encodes this address. A different configured address hides the code. */
export const SUPPORT_QR_ADDRESS = 'rEo9s1W4u1R5STTB287JxhxffSxDftVkPJ';

const ISSUED = { currency: SUPPORT_RLUSD_CURRENCY, issuer: SUPPORT_RLUSD_ISSUER };

function closeSettings(): void {
  const menu = document.querySelector<HTMLElement>('#settings-menu');
  if (menu) menu.hidden = true;
  document.querySelector('#settings-btn')?.setAttribute('aria-expanded', 'false');
}

async function copyText(btn: HTMLButtonElement, value: string, doneKey: 'support.copied' | 'support.copy'): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.left = '-9999px';
    document.body.appendChild(field);
    field.select();
    document.execCommand('copy');
    field.remove();
  }
  const prev = btn.textContent;
  btn.textContent = t(doneKey);
  window.setTimeout(() => {
    btn.textContent = prev ?? t('support.copy');
  }, 1600);
}

export function initSupport(): void {
  const modal = document.querySelector<HTMLElement>('#support-modal');
  const box = modal?.querySelector<HTMLElement>('.support-box');
  const addressEl = document.querySelector<HTMLElement>('#support-address');
  const copyBtn = document.querySelector<HTMLButtonElement>('#support-copy');
  const xaman = document.querySelector<HTMLAnchorElement>('#support-xaman');
  const meter = document.querySelector<HTMLButtonElement>('#support-meter');
  if (!modal || !box || !addressEl || !copyBtn || !xaman) return;

  const address = supportAddress(SUPPORT_CONFIG);
  const tag = supportTag(SUPPORT_CONFIG);
  const progress = supportProgress(SUPPORT_CONFIG);

  if (meter) {
    const label = meter.querySelector<HTMLElement>('#support-meter-text');
    const fill = meter.querySelector<HTMLElement>('.support-meter-fill');
    if (label) label.textContent = progress.text;
    meter.title = SUPPORT_CONFIG.month;
    meter.setAttribute('aria-label', progress.text);
    meter.setAttribute('aria-valuemin', '0');
    meter.setAttribute('aria-valuemax', '100');
    meter.setAttribute('aria-valuenow', String(Math.round(progress.percent)));
    if (fill) fill.style.setProperty('--fill', `${progress.percent}%`);
    window.requestAnimationFrame(() => meter.classList.add('is-shown'));
  }

  const missing = document.querySelector<HTMLElement>('#support-address-missing');
  const addrRow = document.querySelector<HTMLElement>('#support-addr');
  const assets = document.querySelector<HTMLElement>('.support-assets');
  const qr = document.querySelector<HTMLElement>('.support-qr');
  const tagRow = document.querySelector<HTMLElement>('#support-tag');
  const tagValue = document.querySelector<HTMLElement>('#support-tag-value');
  const amounts = modal.querySelector<HTMLElement>('#support-amounts');
  if (address) {
    addressEl.textContent = address;
    if (missing) missing.hidden = true;
    if (addrRow) addrRow.hidden = false;
    if (assets) assets.hidden = false;
    xaman.hidden = false;
    amounts?.classList.remove('is-hidden');
    if (qr) qr.hidden = address !== SUPPORT_QR_ADDRESS;
  } else {
    addressEl.textContent = '';
    if (missing) missing.hidden = false;
    if (addrRow) addrRow.hidden = true;
    if (assets) assets.hidden = true;
    xaman.hidden = true;
    amounts?.classList.add('is-hidden');
    if (qr) qr.hidden = true;
  }
  if (tagRow && tagValue) {
    tagRow.hidden = tag == null;
    tagValue.textContent = tag == null ? '' : String(tag);
  }

  const links = document.querySelector<HTMLElement>('#support-links');
  const kofi = document.querySelector<HTMLAnchorElement>('#support-kofi');
  const sponsors = document.querySelector<HTMLAnchorElement>('#support-github');
  const kofiUrl = supportLink(SUPPORT_CONFIG.kofiUrl);
  const sponsorsUrl = supportLink(SUPPORT_CONFIG.githubSponsorsUrl);
  if (kofi) {
    kofi.hidden = !kofiUrl;
    if (kofiUrl) kofi.href = kofiUrl;
  }
  if (sponsors) {
    sponsors.hidden = !sponsorsUrl;
    if (sponsorsUrl) sponsors.href = sponsorsUrl;
  }
  if (links) links.hidden = !kofiUrl && !sponsorsUrl;

  const goalText = document.querySelector<HTMLElement>('#support-goal-text');
  const goalFill = document.querySelector<HTMLElement>('#support-goal-fill');
  const goal = document.querySelector<HTMLElement>('#support-goal');
  if (goalText) goalText.textContent = progress.text;
  if (goalFill) goalFill.style.setProperty('--fill', `${progress.percent}%`);
  window.requestAnimationFrame(() => goal?.classList.add('is-shown'));

  const assetBtns = modal.querySelectorAll<HTMLButtonElement>('[data-support-asset]');
  const amountLinks = modal.querySelectorAll<HTMLAnchorElement>('[data-support-amount]');
  const xamanLink = xaman;
  let asset: 'xrp' | 'rlusd' = 'xrp';
  const introAmounts = document.querySelector<HTMLElement>('#intro-fund-amounts');
  function paintXaman(): void {
    if (!address) {
      if (introAmounts) introAmounts.hidden = true;
      return;
    }
    if (introAmounts) introAmounts.hidden = false;
    xamanLink.href = xamanPayUrl(address, asset, tag, ISSUED);
    const unit = asset === 'rlusd' ? 'RLUSD' : 'XRP';
    for (const link of amountLinks) {
      const n = Number(link.dataset.supportAmount);
      link.href = xamanPayUrl(address, asset, tag, ISSUED, n);
      link.textContent = `${n} ${unit}`;
    }
    for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-intro-amount]')) {
      const n = Number(link.dataset.introAmount);
      link.href = xamanPayUrl(address, 'xrp', tag, ISSUED, n);
    }
  }
  paintXaman();
  function setAsset(next: 'xrp' | 'rlusd'): void {
    asset = next;
    paintXaman();
    for (const btn of assetBtns) {
      const on = btn.dataset.supportAsset === next;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  for (const btn of assetBtns) {
    btn.addEventListener('click', () => {
      setAsset(btn.dataset.supportAsset === 'rlusd' ? 'rlusd' : 'xrp');
    });
  }

  function setOpen(open: boolean): void {
    modal!.hidden = !open;
    if (open) {
      closeSettings();
      box!.focus();
    }
  }

  for (const sel of ['#support-btn', '#support-meter', '#settings-support', '#intro-support', '#intro-support-hero', '#intro-fund', '#intro-support-end']) {
    document.querySelector(sel)?.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(true);
    });
  }
  document.querySelector('#support-close')?.addEventListener('click', () => setOpen(false));
  modal.querySelector('[data-support-dismiss]')?.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !modal.hidden) {
      ev.preventDefault();
      setOpen(false);
    }
  });
  copyBtn.addEventListener('click', () => {
    if (address) void copyText(copyBtn, address, 'support.copied');
  });
  document.querySelector<HTMLButtonElement>('#support-tag-copy')?.addEventListener('click', () => {
    const btn = document.querySelector<HTMLButtonElement>('#support-tag-copy');
    if (btn && tag != null) void copyText(btn, String(tag), 'support.copied');
  });
}
