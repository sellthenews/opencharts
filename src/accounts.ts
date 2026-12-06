// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { onLangChange, t } from './i18n';
import { getStocksProxyUrl } from './config';
import { resetFirstSync, startAutoSync, syncNow as runSync } from './sync';
import { setThemePickerOpen } from './theme';

export const ACCOUNTS_UNAVAILABLE = 'Accounts are not available yet';

interface PublicUser {
  id: string;
  email: string | null;
  displayName: string | null;
  providers: string[];
}

let user: PublicUser | null = null;
let onStatus: ((message: string, error?: boolean) => void) | null = null;

function apiBase(): string {
  return getStocksProxyUrl();
}

const SESSION_KEY = 'swapwick-session';

/** Drop the old long-lived localStorage token. A fallback lives only in this tab. */
function forgetLegacySession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode */
  }
}

forgetLegacySession();

function storedSession(): string | null {
  forgetLegacySession();
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function storeSession(token: string | null): void {
  forgetLegacySession();
  try {
    if (token) sessionStorage.setItem(SESSION_KEY, token);
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode */
  }
}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const base = apiBase();
  if (!base) throw new Error(ACCOUNTS_UNAVAILABLE);
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const token = storedSession();
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  return fetch(`${base}${path}`, { ...init, headers, credentials: 'include' });
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    /* ignore */
  }
  if (res.status === 404 || res.status === 503) return t('account.unavailable');
  return `${res.status}`;
}

function displayName(u: PublicUser): string {
  return u.displayName || u.email || u.id;
}

function closeHeaderMenu(): void {
  const menu = document.querySelector<HTMLElement>('#header-account-menu');
  const btn = document.querySelector<HTMLButtonElement>('#header-account-btn');
  if (menu) menu.hidden = true;
  btn?.setAttribute('aria-expanded', 'false');
}

function toggleHeaderMenu(): void {
  const menu = document.querySelector<HTMLElement>('#header-account-menu');
  const btn = document.querySelector<HTMLButtonElement>('#header-account-btn');
  if (!menu || !btn) return;
  const open = menu.hidden;
  menu.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function paintHeader(): void {
  const btn = document.querySelector<HTMLButtonElement>('#header-account-btn');
  const label = btn?.querySelector<HTMLElement>('.header-account-label');
  const wrap = document.querySelector<HTMLElement>('#header-account');
  if (!btn || !label) return;
  wrap?.classList.toggle('is-signed', Boolean(user));
  if (user) {
    const name = displayName(user);
    label.removeAttribute('data-i18n');
    label.textContent = name;
    btn.title = t('account.signedInAs', { name });
    btn.setAttribute('aria-label', t('toolbar.account'));
    btn.setAttribute('aria-haspopup', 'menu');
  } else {
    label.setAttribute('data-i18n', 'toolbar.signIn');
    label.textContent = t('toolbar.signIn');
    btn.title = t('toolbar.signIn');
    btn.setAttribute('aria-label', t('toolbar.signIn'));
    btn.removeAttribute('aria-haspopup');
    closeHeaderMenu();
  }
}

function paint(): void {
  const signed = document.querySelector<HTMLElement>('#account-signed');
  const guest = document.querySelector<HTMLElement>('#account-guest');
  const who = document.querySelector<HTMLElement>('#account-who');
  if (signed) signed.hidden = !user;
  if (guest) guest.hidden = Boolean(user);
  if (who && user) who.textContent = t('account.signedInAs', { name: displayName(user) });
  paintHeader();
}

function setMsg(text: string, error = false): void {
  const el = document.querySelector<HTMLElement>('#account-msg');
  if (!el) return;
  el.textContent = text;
  el.hidden = !text;
  el.classList.toggle('is-error', error);
}

async function refreshMe(): Promise<void> {
  try {
    const res = await api('/auth/me');
    if (res.status === 401) {
      user = null;
      notifyAuth();
      return;
    }
    if (!res.ok) {
      user = null;
      notifyAuth();
      if (res.status === 404 || res.status === 503) setMsg(t('account.unavailable'), true);
      return;
    }
    const body = (await res.json()) as { user?: PublicUser };
    user = body.user ?? null;
    notifyAuth();
  } catch {
    user = null;
    notifyAuth();
  }
}

async function syncAfterLogin(): Promise<void> {
  resetFirstSync();
  await syncNow();
  onStatus?.(t('account.synced'));
}

export function isSignedIn(): boolean {
  return Boolean(user);
}

let openAccount: () => void = () => {};

export function openAccountModal(): void {
  openAccount();
}

const authListeners = new Set<() => void>();

export function onAuthChange(cb: () => void): void {
  authListeners.add(cb);
}

function notifyAuth(): void {
  paint();
  for (const cb of authListeners) cb();
}

/** Accounts are required only when the Worker answers /auth/me. A missing or unconfigured Worker leaves the chart open. */
export async function resolveAuthGate(): Promise<'off' | 'on'> {
  if (typeof navigator !== 'undefined' && navigator.webdriver) return 'off';
  try {
    const res = await api('/auth/me');
    if (res.ok) {
      const body = (await res.json()) as { user?: PublicUser };
      user = body.user ?? null;
      notifyAuth();
      return 'on';
    }
    if (res.status === 401) {
      user = null;
      notifyAuth();
      return 'on';
    }
    return 'off';
  } catch {
    return 'off';
  }
}

export async function fetchMemberCount(): Promise<number | null> {
  try {
    const res = await api('/auth/count');
    if (!res.ok) return null;
    const body = (await res.json()) as { n?: unknown };
    return typeof body.n === 'number' && Number.isFinite(body.n) && body.n >= 0 ? body.n : null;
  } catch {
    return null;
  }
}

export function initAccounts(opts: {
  onStatus: (message: string, error?: boolean) => void;
  onRemoteChange: (keys: string[], first: boolean) => void;
}): void {
  onStatus = opts.onStatus;
  startAutoSync({
    api: (path, init) => api(path, init),
    signedIn: () => Boolean(user),
    onRemoteChange: opts.onRemoteChange,
  });
  const modal = document.querySelector<HTMLElement>('#account-modal');
  const openBtn = document.querySelector<HTMLButtonElement>('#settings-account');
  const closeBtn = document.querySelector<HTMLButtonElement>('#account-close');
  const headerBtn = document.querySelector<HTMLButtonElement>('#header-account-btn');
  if (!modal) return;

  openAccount = () => open();

  function open(): void {
    closeHeaderMenu();
    document.querySelector<HTMLElement>('#settings-menu')?.setAttribute('hidden', '');
    setThemePickerOpen(false);
    const settingsMenu = document.querySelector<HTMLElement>('#settings-menu');
    if (settingsMenu) settingsMenu.hidden = true;
    document.querySelector('#settings-btn')?.setAttribute('aria-expanded', 'false');
    modal!.hidden = false;
    setMsg('');
    void refreshMe();
  }
  function close(): void {
    modal!.hidden = true;
  }

  openBtn?.addEventListener('click', () => open());
  headerBtn?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (user) toggleHeaderMenu();
    else open();
  });
  document.querySelector('#header-account-open')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    open();
  });
  document.querySelector('#header-account-logout')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    closeHeaderMenu();
    void signOut();
  });
  document.addEventListener('click', (ev) => {
    const wrap = document.querySelector('#header-account');
    if (wrap && !wrap.contains(ev.target as Node)) closeHeaderMenu();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (!modal.hidden) {
      close();
      return;
    }
    closeHeaderMenu();
  });
  onLangChange(() => paintHeader());
  closeBtn?.addEventListener('click', () => close());
  modal.querySelector('.fib-modal-backdrop')?.addEventListener('click', () => close());

  document.querySelector('#account-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void submitAuth('register');
  });
  document.querySelector('#account-register')?.addEventListener('click', (ev) => {
    ev.preventDefault();
    void submitAuth('register');
  });
  document.querySelector('#account-login')?.addEventListener('click', (ev) => {
    ev.preventDefault();
    void submitAuth('login');
  });
  document.querySelector('#account-logout')?.addEventListener('click', () => void signOut());
  document.querySelector('#account-sync')?.addEventListener('click', () => void syncNow());

  const base = apiBase();
  for (const id of ['#account-github', '#gate-github']) {
    const link = document.querySelector<HTMLAnchorElement>(id);
    if (link) link.href = base ? `${base}/auth/github` : '#';
  }
  for (const id of ['#account-google', '#gate-google']) {
    const link = document.querySelector<HTMLAnchorElement>(id);
    if (link) link.href = base ? `${base}/auth/google` : '#';
  }

  void finishReturn().then(() => {
    if (user) void runSync();
  });
}

function clearReturnHash(): void {
  history.replaceState(null, '', window.location.pathname + window.location.search);
}

async function cookieKept(): Promise<boolean> {
  const base = apiBase();
  if (!base) return false;
  try {
    const res = await fetch(`${base}/auth/me`, { credentials: 'include' });
    return res.ok;
  } catch {
    return false;
  }
}

async function finishProviderCode(code: string): Promise<void> {
  const res = await api('/auth/exchange', { method: 'POST', body: JSON.stringify({ code }) });
  if (!res.ok) {
    open();
    setMsg(t('account.oauthFailed'), true);
    return;
  }
  const body = (await res.json()) as { user?: PublicUser; token?: string };
  user = body.user ?? null;
  notifyAuth();
  const kept = await cookieKept();
  if (kept || !body.token) storeSession(null);
  else storeSession(body.token);
  if (!kept && !body.token) {
    user = null;
    notifyAuth();
    open();
    setMsg(t('account.oauthFailed'), true);
    return;
  }
  if (!kept && body.token) await refreshMe();
  open();
  if (user) {
    await syncAfterLogin();
  } else {
    setMsg(t('account.oauthFailed'), true);
  }
}

async function finishReturn(): Promise<void> {
  const flag = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const code = flag.get('account') === 'code' ? flag.get('c') : null;
  if (code) {
    clearReturnHash();
    try {
      await finishProviderCode(code);
    } catch (err) {
      open();
      setMsg(t('account.syncFailed', { message: String(err instanceof Error ? err.message : err) }), true);
    }
    return;
  }
  await refreshMe();
  if (flag.get('account') === 'ok') {
    clearReturnHash();
    open();
    if (user) {
      try {
        await syncAfterLogin();
      } catch (err) {
        setMsg(t('account.syncFailed', { message: String(err instanceof Error ? err.message : err) }), true);
      }
    }
  } else if (flag.get('account') === 'oauth_failed') {
    clearReturnHash();
    open();
    setMsg(t('account.oauthFailed'), true);
  }
}

export async function signInWithPassword(email: string, password: string): Promise<string | null> {
  if (!email.includes('@')) return t('account.badEmail');
  if (password.length < 8) return t('account.badPassword');
  try {
    const res = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    if (!res.ok) return await readError(res);
    const body = (await res.json()) as { user?: PublicUser };
    user = body.user ?? null;
    notifyAuth();
    await syncAfterLogin();
    return null;
  } catch (err) {
    return t('account.error', { message: String(err instanceof Error ? err.message : err) });
  }
}

async function submitAuth(mode: 'login' | 'register'): Promise<void> {
  const email = document.querySelector<HTMLInputElement>('#account-email')?.value ?? '';
  const password = document.querySelector<HTMLInputElement>('#account-password')?.value ?? '';
  const confirm = document.querySelector<HTMLInputElement>('#account-confirm')?.value ?? '';
  if (mode === 'register') {
    if (!email.includes('@')) {
      setMsg(t('account.badEmail'), true);
      return;
    }
    if (password.length < 8) {
      setMsg(t('account.badPassword'), true);
      return;
    }
    if (password !== confirm) {
      setMsg(t('account.passwordMismatch'), true);
      return;
    }
    try {
      const res = await api('/auth/register', { method: 'POST', body: JSON.stringify({ email, password }) });
      if (!res.ok) {
        setMsg(await readError(res), true);
        return;
      }
      const body = (await res.json()) as { user?: PublicUser };
      user = body.user ?? null;
      notifyAuth();
      setMsg('');
      await syncAfterLogin();
    } catch (err) {
      setMsg(t('account.error', { message: String(err instanceof Error ? err.message : err) }), true);
    }
    return;
  }
  const err = await signInWithPassword(email, password);
  setMsg(err ?? '', Boolean(err));
}

async function signOut(): Promise<void> {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch {
    /* still clear locally */
  }
  storeSession(null);
  user = null;
  notifyAuth();
  setMsg(t('account.logoutDone'));
  onStatus?.(t('account.logoutDone'));
}

async function syncNow(): Promise<void> {
  if (!user) return;
  try {
    await runSync();
    setMsg(t('account.synced'));
    onStatus?.(t('account.synced'));
  } catch (err) {
    const message = String(err instanceof Error ? err.message : err);
    setMsg(t('account.syncFailed', { message }), true);
    onStatus?.(t('account.syncFailed', { message }), true);
  }
}
