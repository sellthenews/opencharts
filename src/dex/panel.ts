// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/** DEX side panel for the XRP Ledger and Xahau: book, depth, trade, swap, AMM and account. */

import { t, onLangChange } from '../i18n';
import { assetIconHtml, hydrateAssetIcons } from '../asset-icon';
import { escapeHtml } from '../html';
import { ledgerRpc } from '../sources/ledger-rpc';
import { amountValue, getDexNetwork, type LedgerAmount } from '../sources/dex-networks';
import { lookupDexPair } from '../sources/dex';
import { CLASSIC_ADDRESS_RE, decodeXrplCurrency, type DexPairRef } from '../sources/ledger-tokens';
import { depthCurve, estimateFill, fetchOrderBook, groupLevels, spread, type OrderBook } from './book';
import { snapshotOrderBook } from './market-snapshot';
import { priceDecimals } from '../ohlc-legend';
import { afterCandleLoad } from '../sources/candle-priority';
import { fetchAccount, fetchHistory, fetchOpenOffers, nativeOutXrp, spendableNative, type AccountSnapshot } from './account';
import { engineReason } from './result';
import {
  NATIVE,
  amount as ledgerAmount,
  buildAmmDeposit,
  buildAmmWithdraw,
  buildCancel,
  buildOffer,
  buildTrustSet,
  firstMissingTrustline,
  explorerAccountUrl,
  explorerTxUrl,
  isNative,
  withLastLedger,
  type Asset,
  type LedgerId,
  type TxJson,
} from './tx';
import { connectXaman, disconnectXaman, initXaman, onXamanChange, xamanState } from './xaman';
import { signWithWallet, walletSession } from './wallets';
import { batchPayloadErrors, batchSupported, buildBatch, xappActive } from './xapp';
import { formatAmountInput, parseAmount } from './amount';
import { DEFAULT_SLIPPAGE, buildFeePayment, executionPrice, feeInstruction, feeSummary, networkFeeLabel, priceImpactPct, referralPayments, shouldChargeFee, swapOffer, swapPreviewLines, xrpscanTxUrl, type FeeInstruction, type SwapOrderType } from './swap-exec';
import { FEE_WALLET_ADDRESS, NETWORK_FEE_DROPS, REFERRAL_SHARE, calcAmmDepositFee, calcSwapFees } from '../config/fees';
import { captureReferral, loadReferral } from './referral';
import { clearWatchedAddresses } from './account-scope';
import { isClassicAddress } from './wallet-pnl';
import { latestPnlReport, onPnlReport } from './wallet-ui';
import { xahauTokenInfo } from './xahau-pairs';
import { lookalikeWarning, type IssuerFlags } from './issuers';
import { verificationBadge, verifyToken } from './token-verification';

type Tab = 'book' | 'trade' | 'swap' | 'amm' | 'account';
const DEX_TAB_KEY = 'opencharts:dex-tab';
type AcctTab = 'tokens' | 'pnl' | 'pools' | 'nft' | 'orders' | 'history';


function fmt(n: number | null | undefined, digits = 6): string {
  if (n == null || !Number.isFinite(n)) return '—';
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (abs < 1) return n.toLocaleString('en-US', { maximumFractionDigits: Math.max(digits, priceDecimals(n)) });
  return Number(n.toPrecision(digits)).toString();
}

function short(addr: string): string {
  return addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr;
}

function code(asset: Asset): string {
  return decodeXrplCurrency(asset.currency);
}

function readDexTab(): Tab {
  try {
    const raw = localStorage.getItem(DEX_TAB_KEY);
    if (raw === 'book' || raw === 'trade' || raw === 'swap' || raw === 'amm' || raw === 'account') return raw;
  } catch {
    /* ignore */
  }
  return 'account';
}

function rememberDexTab(next: Tab): void {
  try {
    localStorage.setItem(DEX_TAB_KEY, next);
  } catch {
    /* ignore */
  }
}

function num(el: HTMLInputElement | null): number {
  return parseAmount(el?.value ?? '');
}

function normalizeDecimalInput(input: HTMLInputElement): void {
  const raw = input.value;
  if (!raw) return;
  const trimmed = raw.trim();
  const marks = trimmed.match(/[.,]/g) ?? [];
  if (/[.,]$/.test(trimmed) && marks.length === 1) {
    const next = trimmed.replace(/[\u00a0\u202f\s]/g, '').replace(',', '.');
    if (next !== raw) {
      const start = input.selectionStart;
      const end = input.selectionEnd;
      input.value = next;
      if (start != null && end != null) input.setSelectionRange(start, end);
    }
    return;
  }
  if (!/[\s\u00a0\u202f,]/.test(raw) && marks.length <= 1) return;
  const parsed = parseAmount(raw);
  if (!Number.isFinite(parsed)) return;
  const plain = formatAmountInput(parsed, 8);
  if (plain === raw) return;
  const start = input.selectionStart;
  const end = input.selectionEnd;
  input.value = plain;
  if (start != null && end != null) input.setSelectionRange(Math.min(start, plain.length), Math.min(end, plain.length));
}

function unreadableAmount(form: HTMLFormElement, names: string[]): boolean {
  return names.some((name) => {
    const el = form.querySelector<HTMLInputElement>(`[name="${name}"]`);
    return Boolean(el && el.value.trim() && !Number.isFinite(parseAmount(el.value)));
  });
}

export interface DexPanelApi {
  setPair(sourceId: string, pairId: string): void;
  setVisible(on: boolean): void;
}

export function initDexPanel(root: HTMLElement, opts: { onNetwork: (ledger: LedgerId) => void }): DexPanelApi {
  void captureReferral();
  clearWatchedAddresses();
  let watchedAddress = '';
  let ledger: LedgerId = 'xrpl';
  let pair: DexPairRef | null = null;
  let base: Asset = { currency: 'XRP' };
  let quote: Asset = { currency: 'RLUSD' };
  let tab: Tab = readDexTab();
  let acctTab: AcctTab = 'tokens';
  let hideZero = true;
  let holdSort: 'token' | 'hold' | 'price' | 'share' | 'pnl' = 'hold';
  let holdDir: 'desc' | 'asc' = 'desc';
  let holdPage = 0;
  const holdPageSize = 8;
  let book: OrderBook | null = null;
  let bookErr = '';
  let visible = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let account: AccountSnapshot | null = null;
  let accountErr = '';
  let flags: IssuerFlags[] = [];
  let side: 'buy' | 'sell' = 'buy';
  let orderType: 'limit' | 'market' = 'limit';
  let swapOrder: SwapOrderType = 'market';
  let preview: { tx: TxJson; summary: string[]; warn: string[]; fee: FeeInstruction | null; orderType: SwapOrderType | 'amm' | 'other'; feeBanner: string | null } | null = null;
  let signNote = '';
  let resumeSwap: HTMLFormElement | null = null;
  let bookPick: { price: number; side: 'buy' | 'sell' } | null = null;
  let amm: { reserveA: number; reserveB: number; lpSupply: number; lpCurrency: string; lpIssuer: string; fee: number; account: string } | null = null;
  let ammErr = '';
  let pairSeq = 0;
  let riskAccepted = false;

  root.innerHTML = `
    <div class="dex-head">
      <div class="dex-net" role="tablist" aria-label="Ledger">
        <button type="button" role="tab" data-dex-net="xrpl">XRPL</button>
        <button type="button" role="tab" data-dex-net="xahau">Xahau</button>
      </div>
      <button type="button" id="xaman-btn" class="xaman-btn" disabled></button>
    </div>
    <div class="dex-pair" id="dex-pair"></div>
    <div class="dex-tabs" role="tablist">
      <button type="button" role="tab" data-dex-tab="account"></button>
      <button type="button" role="tab" data-dex-tab="trade"></button>
      <button type="button" role="tab" data-dex-tab="swap"></button>
      <button type="button" role="tab" data-dex-tab="amm"></button>
      <button type="button" role="tab" data-dex-tab="book"></button>
    </div>
    <div class="dex-body" id="dex-body"></div>
    <p class="dex-foot" id="dex-foot"></p>`;

  const body = root.querySelector<HTMLElement>('#dex-body')!;
  const pairEl = root.querySelector<HTMLElement>('#dex-pair')!;
  const xamanBtn = root.querySelector<HTMLButtonElement>('#xaman-btn')!;
  const foot = root.querySelector<HTMLElement>('#dex-foot')!;

  function watchAddress(): string {
    return xamanState().account ?? watchedAddress;
  }

  function paintStatic(): void {
    root.querySelectorAll<HTMLElement>('[data-dex-net]').forEach((b) => {
      const on = b.dataset.dexNet === ledger;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const labels: Record<Tab, string> = { book: t('dex.tabBook'), trade: t('dex.tabTrade'), swap: t('dex.tabSwap'), amm: 'AMM', account: t('dex.tabAccount') };
    root.querySelectorAll<HTMLButtonElement>('[data-dex-tab]').forEach((b) => {
      const id = b.dataset.dexTab as Tab;
      b.textContent = labels[id];
      b.hidden = id === 'amm' && ledger !== 'xrpl';
      b.classList.toggle('is-active', id === tab);
      b.setAttribute('aria-selected', id === tab ? 'true' : 'false');
    });
    foot.textContent = t('dex.footNote');
    paintXaman();
  }

  function paintXaman(): void {
    if (xappActive()) {
      xamanBtn.hidden = true;
      return;
    }
    const s = xamanState();
    xamanBtn.classList.toggle('is-connected', Boolean(s.account));
    if (!s.configured) {
      xamanBtn.disabled = true;
      xamanBtn.textContent = xappActive() ? t('dex.xamanNotReady') : t('dex.connect');
      xamanBtn.title = t('dex.xamanNotReady');
    } else if (s.account) {
      xamanBtn.disabled = false;
      xamanBtn.textContent = short(s.account);
      xamanBtn.title = t('dex.disconnect');
    } else {
      xamanBtn.disabled = s.busy;
      xamanBtn.textContent = t('dex.connect');
      xamanBtn.title = t('dex.connect');
    }
  }

  function paintPair(): void {
    if (!pair) {
      pairEl.innerHTML = `<span class="dex-muted">${escapeHtml(t('dex.pickPair'))}</span>`;
      return;
    }
    const badges: string[] = [];
    for (const f of flags) {
      const tok = f.issuer === base.issuer ? code(base) : code(quote);
      const parts: string[] = [];
      if (f.verified) parts.push(`<span class="dex-badge ok">${escapeHtml(t('dex.verified'))}</span>`);
      if (f.domain) parts.push(`<span class="dex-badge">${escapeHtml(f.domain)}</span>`);
      if (f.blackholed) parts.push(`<span class="dex-badge ok">${escapeHtml(t('dex.blackholed'))}</span>`);
      if (f.globalFreeze) parts.push(`<span class="dex-badge bad">${escapeHtml(t('dex.frozen'))}</span>`);
      if (f.clawback) parts.push(`<span class="dex-badge warn">${escapeHtml(t('dex.clawback'))}</span>`);
      if (f.requireAuth) parts.push(`<span class="dex-badge warn">${escapeHtml(t('dex.requireAuth'))}</span>`);
      if (f.hooks) parts.push(`<span class="dex-badge warn">Hook</span>`);
      if (f.holders) parts.push(`<span class="dex-badge">${escapeHtml(t('dex.holders', { n: fmt(f.holders) }))}</span>`);
      const warn = f.lookalike ? `<p class="dex-warn" role="note">${escapeHtml(t('dex.lookalike', { code: tok }))}</p>` : '';
      badges.push(
        `<div class="dex-issuer"><span class="dex-muted">${escapeHtml(tok)} · <a href="${explorerAccountUrl(ledger, f.issuer)}" target="_blank" rel="noopener noreferrer">${escapeHtml(short(f.issuer))}</a></span> ${parts.join(' ')}</div>${warn}`,
      );
    }
    const issued = [base, quote].filter((a) => a.issuer);
    const statuses = issued.map((a) => verifyToken({ currencyCode: a.currency, issuer: a.issuer }));
    const headBadge = statuses.includes('impersonation')
      ? verificationBadge('impersonation')
      : statuses.includes('verified')
        ? verificationBadge('verified')
        : '';
    const pairName = code(quote) === 'XRP' || code(quote) === 'XAH' ? code(base) : `${code(base)}/${code(quote)}`;
    pairEl.innerHTML = `<strong>${escapeHtml(pairName)}</strong> ${headBadge} <span class="dex-muted">${ledger === 'xahau' ? 'Xahau' : 'XRPL'}</span>${badges.join('')}`;
  }

  /* ---------------- data ---------------- */

  async function resolveAssets(ref: DexPairRef): Promise<{ base: Asset; quote: Asset }> {
    const native = NATIVE[ref.networkId === 'xahau' ? 'xahau' : 'xrpl'];
    const side = (cur: string, issuer?: string): Asset => (!issuer && (cur === native || cur === 'XRP' || cur === 'XAH') ? { currency: native } : { currency: cur, issuer });
    if (ref.kind === 'amm' && ref.account && (ref.quote === 'QUOTE' || !ref.quoteIssuer && !ref.baseIssuer)) {
      const net = getDexNetwork('xrpl')!;
      const info = await ledgerRpc<{ amm?: { amount?: LedgerAmount; amount2?: LedgerAmount } }>(net, 'amm_info', { amm_account: ref.account, ledger_index: 'validated' });
      const a = amountValue(info.amm?.amount, 'XRP');
      const b = amountValue(info.amm?.amount2, 'XRP');
      const rawA = info.amm?.amount;
      const rawB = info.amm?.amount2;
      const assetOf = (raw: LedgerAmount | undefined, v: typeof a): Asset =>
        typeof raw === 'string' || !raw ? { currency: 'XRP' } : { currency: raw.currency, issuer: raw.issuer ?? v?.issuer };
      return { base: assetOf(rawA, a), quote: assetOf(rawB, b) };
    }
    return { base: side(ref.base, ref.baseIssuer), quote: side(ref.quote, ref.quoteIssuer) };
  }

  async function loadIssuerFlags(seq: number): Promise<void> {
    const net = getDexNetwork(ledger);
    if (!net) return;
    const tokens = [base, quote].filter((a) => a.issuer) as Array<Required<Asset>>;
    const out: IssuerFlags[] = [];
    for (const tok of tokens) {
      const f: IssuerFlags = { issuer: tok.issuer, globalFreeze: false, clawback: false, requireAuth: false, blackholed: false, hooks: false, lookalike: lookalikeWarning(tok.currency, tok.issuer) };
      const meta = ledger === 'xahau' ? xahauTokenInfo(tok.currency, tok.issuer) : undefined;
      if (meta) {
        f.verified = meta.verified;
        f.blackholed = meta.blackholed;
        f.holders = meta.holders;
      }
      try {
        const info = await ledgerRpc<{ account_data?: Record<string, unknown> }>(net, 'account_info', { account: tok.issuer, ledger_index: 'validated' });
        const d = info.account_data ?? {};
        const fl = Number(d.Flags ?? 0);
        f.globalFreeze = Boolean(fl & 0x00400000);
        f.requireAuth = Boolean(fl & 0x00040000);
        f.clawback = Boolean(fl & 0x80000000);
        // Master key disabled and no regular key: nobody can sign for the issuer again.
        if (fl & 0x00100000 && !d.RegularKey) f.blackholed = true;
        if (typeof d.Domain === 'string' && d.Domain) {
          try {
            f.domain = decodeURIComponent(d.Domain.replace(/[0-9A-F]{2}/gi, '%$&')).slice(0, 48);
          } catch {
            /* ignore undecodable domain */
          }
        }
        f.hooks = Boolean(d.HookNamespaces || d.HookStateCount);
      } catch {
        /* flags stay unknown */
      }
      out.push(f);
    }
    if (seq !== pairSeq) return;
    flags = out;
    paintPair();
  }

  async function loadBook(): Promise<void> {
    const seq = pairSeq;
    const snap = await snapshotOrderBook(base, quote);
    if (seq !== pairSeq) return;
    if (snap) {
      book = snap;
      bookErr = '';
      refreshBookView();
    }
    await afterCandleLoad();
    if (seq !== pairSeq) return;
    try {
      const next = await fetchOrderBook(ledger, base, quote);
      if (seq !== pairSeq) return;
      book = next;
      bookErr = '';
    } catch (err) {
      if (seq !== pairSeq) return;
      bookErr = err instanceof Error ? err.message : String(err);
    }
    refreshBookView();
  }

  async function loadAccount(): Promise<void> {
    const addr = watchAddress();
    if (!CLASSIC_ADDRESS_RE.test(addr)) {
      account = null;
      return;
    }
    try {
      account = await fetchAccount(ledger, addr);
      accountErr = '';
    } catch (err) {
      account = null;
      accountErr = err instanceof Error ? err.message : String(err);
    }
  }

  async function loadAmm(): Promise<void> {
    amm = null;
    ammErr = '';
    if (ledger !== 'xrpl') return;
    const net = getDexNetwork('xrpl')!;
    const spec = (a: Asset) => (isNative(a, 'xrpl') ? { currency: 'XRP' } : { currency: ledgerAmountCurrency(a), issuer: a.issuer });
    try {
      const res = await ledgerRpc<{ amm?: { account?: string; amount?: LedgerAmount; amount2?: LedgerAmount; lp_token?: { currency: string; issuer: string; value: string }; trading_fee?: number } }>(net, 'amm_info', {
        asset: spec(base),
        asset2: spec(quote),
        ledger_index: 'validated',
      });
      const a = amountValue(res.amm?.amount, 'XRP');
      const b = amountValue(res.amm?.amount2, 'XRP');
      if (!res.amm || !a || !b || !res.amm.lp_token) throw new Error(t('dex.noPool'));
      const flipped = decodeXrplCurrency(a.currency).toUpperCase() !== code(base).toUpperCase();
      amm = {
        reserveA: flipped ? b.value : a.value,
        reserveB: flipped ? a.value : b.value,
        lpSupply: Number(res.amm.lp_token.value),
        lpCurrency: res.amm.lp_token.currency,
        lpIssuer: res.amm.lp_token.issuer,
        fee: Number(res.amm.trading_fee ?? 0) / 1000,
        account: String(res.amm.account ?? ''),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      ammErr = /actNotFound|ammNotFound|not found/i.test(msg) ? t('dex.noPool') : msg;
    }
  }

  function ledgerAmountCurrency(a: Asset): string {
    const amt = ledgerAmount(a, 1, 'xrpl');
    return typeof amt === 'string' ? 'XRP' : amt.currency;
  }

  function startPolling(): void {
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      if (!visible || document.hidden) return;
      if (tab === 'book' || tab === 'trade' || tab === 'swap') void loadBook();
    }, 8000);
  }

  /* ---------------- rendering ---------------- */

  const BOOK_ROWS = 8;
  let bookPaintAt = 0;
  let bookPaintTimer: number | undefined;

  function bookRowHtml(kind: 'ask' | 'bid', index: number): string {
    return `<button type="button" class="dex-lvl ${kind} is-empty" data-book-row="${kind}-${index}" disabled><span></span><span></span></button>`;
  }

  function bookHtml(): string {
    if (!book && bookErr) return `<p class="dex-muted">${escapeHtml(bookErr)}</p>`;
    if (!book) return `<p class="dex-muted">${escapeHtml(t('dex.loading'))}</p>`;
    const asks = Array.from({ length: BOOK_ROWS }, (_, i) => bookRowHtml('ask', i)).join('');
    const bids = Array.from({ length: BOOK_ROWS }, (_, i) => bookRowHtml('bid', i)).join('');
    return `<section class="book-card">
      <h3>${escapeHtml(t('dex.bookTitle'))}</h3>
      <div class="dex-book">
      <div class="dex-lvl head"><span>${escapeHtml(t('dex.price'))} (${escapeHtml(code(quote))})</span><span>${escapeHtml(t('dex.size'))} (${escapeHtml(code(base))})</span></div>
      ${asks}
      <div class="dex-spread">${escapeHtml(t('dex.spread'))} <strong>—</strong></div>
      ${bids}
      <p class="dex-muted book-empty" hidden>${escapeHtml(t('dex.emptyBook'))}</p>
      </div>
    </section>
    <form class="dex-trade" data-dex-form="book-limit">
      <p class="dex-muted">${bookPick ? `${bookPick.side === 'buy' ? escapeHtml(t('dex.buy')) : escapeHtml(t('dex.sell'))} 0% limit @ ${fmt(bookPick.price, 8)} ${escapeHtml(code(quote))}` : 'Pick a price in the book.'}</p>
      <label>Size <input name="size" inputmode="decimal" placeholder="${escapeHtml(code(base))}" /></label>
      <button type="submit" class="dex-go" ${bookPick ? '' : 'disabled'}>Place 0% limit</button>
    </form>
    <canvas id="dex-depth" class="dex-depth" width="320" height="140" aria-label="${escapeHtml(t('dex.depth'))}"></canvas>`;
  }

  function paintBook(): void {
    const host = body.querySelector<HTMLElement>('.dex-book');
    if (!host || !book) return;
    const scroll = body.scrollTop;
    const asks = groupLevels(book.asks, BOOK_ROWS).reverse();
    const bids = groupLevels(book.bids, BOOK_ROWS);
    const max = Math.max(1, ...asks.map((l) => l.size), ...bids.map((l) => l.size));
    const fill = (kind: 'ask' | 'bid', levels: { price: number; size: number }[], padTop: boolean): void => {
      for (let i = 0; i < BOOK_ROWS; i++) {
        const el = host.querySelector<HTMLButtonElement>(`[data-book-row="${kind}-${i}"]`);
        if (!el) return;
        const slot = padTop ? i - (BOOK_ROWS - levels.length) : i;
        const level = slot >= 0 ? levels[slot] : undefined;
        const cells = el.querySelectorAll('span');
        if (!level) {
          el.classList.add('is-empty');
          el.disabled = true;
          el.removeAttribute('data-price');
          el.style.setProperty('--w', '0%');
          if (cells[0]) cells[0].textContent = '';
          if (cells[1]) cells[1].textContent = '';
          continue;
        }
        el.classList.remove('is-empty');
        el.disabled = false;
        el.dataset.price = String(level.price);
        el.style.setProperty('--w', `${Math.round((level.size / max) * 100)}%`);
        if (cells[0]) cells[0].textContent = fmt(level.price);
        if (cells[1]) cells[1].textContent = fmt(level.size);
      }
    };
    fill('ask', asks, true);
    fill('bid', bids, false);
    const s = spread(book);
    const pct = host.querySelector('.dex-spread strong');
    if (pct) pct.textContent = s.pct == null ? '—' : `${s.pct >= 0.1 ? s.pct.toFixed(1) : s.pct.toFixed(2)}%`;
    const empty = host.querySelector<HTMLElement>('.book-empty');
    if (empty) empty.hidden = book.asks.length > 0 || book.bids.length > 0;
    body.scrollTop = scroll;
  }

  function scheduleBookPaint(): void {
    if (!body.querySelector('.dex-book')) {
      render();
      return;
    }
    const wait = 1000 - (Date.now() - bookPaintAt);
    if (wait <= 0) {
      bookPaintAt = Date.now();
      paintBook();
      return;
    }
    if (bookPaintTimer != null) return;
    bookPaintTimer = window.setTimeout(() => {
      bookPaintTimer = undefined;
      bookPaintAt = Date.now();
      paintBook();
    }, wait);
  }

  function refreshBookView(): void {
    if (tab !== 'book' && tab !== 'trade' && tab !== 'swap') return;
    if (tab === 'book') scheduleBookPaint();
    else render();
  }

  function drawDepth(): void {
    const canvas = body.querySelector<HTMLCanvasElement>('#dex-depth');
    if (!canvas || !book) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 140;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    const curve = depthCurve(book, 0.25);
    if (curve.mid == null || (!curve.bids.length && !curve.asks.length)) return;
    const prices = [...curve.bids.map((p) => p[0]), ...curve.asks.map((p) => p[0])];
    const lo = Math.min(...prices);
    const hi = Math.max(...prices);
    const top = Math.max(...curve.bids.map((p) => p[1]), ...curve.asks.map((p) => p[1]), 1e-12);
    const x = (p: number) => (hi === lo ? w / 2 : ((p - lo) / (hi - lo)) * (w - 8) + 4);
    const y = (v: number) => h - 14 - (v / top) * (h - 22);
    const style = getComputedStyle(root);
    const area = (pts: Array<[number, number]>, color: string, fromMid: boolean) => {
      if (!pts.length) return;
      ctx.beginPath();
      ctx.moveTo(x(curve.mid!), h - 14);
      let prev = 0;
      for (const [p, v] of pts) {
        ctx.lineTo(x(p), y(prev));
        ctx.lineTo(x(p), y(v));
        prev = v;
      }
      const end = fromMid ? lo : hi;
      ctx.lineTo(x(end), y(prev));
      ctx.lineTo(x(end), h - 14);
      ctx.closePath();
      ctx.fillStyle = `${color}33`;
      ctx.strokeStyle = color;
      ctx.fill();
      ctx.stroke();
    };
    area(curve.bids, style.getPropertyValue('--up').trim() || '#2dd4bf', true);
    area(curve.asks, style.getPropertyValue('--down').trim() || '#ef4444', false);
    ctx.fillStyle = style.getPropertyValue('--muted').trim() || '#888';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(fmt(lo), 4, h - 2);
    const midText = fmt(curve.mid);
    ctx.fillText(midText, w / 2 - ctx.measureText(midText).width / 2, h - 2);
    const hiText = fmt(hi);
    ctx.fillText(hiText, w - 4 - ctx.measureText(hiText).width, h - 2);
  }

  function balanceOf(a: Asset): number | null {
    if (!account) return null;
    if (isNative(a, ledger)) return Math.max(0, account.native - account.reserve);
    const line = account.lines.find((l) => l.issuer === a.issuer && decodeXrplCurrency(l.currency).toUpperCase() === code(a).toUpperCase());
    return line ? line.value : 0;
  }

  function hasLine(a: Asset): boolean {
    if (isNative(a, ledger) || !account) return true;
    return account.lines.some((l) => l.issuer === a.issuer && decodeXrplCurrency(l.currency).toUpperCase() === code(a).toUpperCase());
  }

  function previewHtml(): string {
    if (!preview) return signNote ? `<p class="dex-note" role="status">${signNote}</p>` : '';
    const s = xamanState();
    const blocked = preview.tx.TransactionType === 'Payment' && swapRiskBlocked();
    const reserveNeed = nativeOutXrp(preview.tx) + (preview.tx.TransactionType === 'TrustSet' && account?.exists ? account.reserveInc : 0);
    const reserveBlocked = Boolean(account?.exists && spendableNative(account.native, account.reserve) + 1e-9 < reserveNeed);
    const signLabel = preview.tx.TransactionType === 'TrustSet'
      ? t('dex.addToken')
      : !s.configured ? t('dex.xamanNotReady') : !s.account ? (xappActive() ? t('dex.sign') : t('dex.connectFirst')) : t('dex.sign');
    return `<div class="dex-preview" role="region" aria-label="${escapeHtml(t('dex.preview'))}">
      <h3>${escapeHtml(t('dex.preview'))}</h3>
      <ul>${preview.summary.map((l) => (l === 'Swapwick fee: 0% Free' ? '<li class="is-up">0% Free</li>' : `<li>${escapeHtml(l)}</li>`)).join('')}</ul>
      ${account?.exists ? `<p class="dex-note">Base reserve ${fmt(account.reserveBase)} ${escapeHtml(NATIVE[ledger])} + owner reserve ${fmt(account.reserveInc)} × ${account.ownerCount}. Spendable ${fmt(spendableNative(account.native, account.reserve))} ${escapeHtml(NATIVE[ledger])}.</p>` : ''}
      ${preview.warn.map((w) => `<p class="dex-warn">${escapeHtml(w)}</p>`).join('')}
      <details><summary>JSON</summary><pre>${escapeHtml(JSON.stringify(preview.tx, null, 2))}</pre></details>
      ${preview.feeBanner ? `<p class="xapp-fee${preview.feeBanner === '0% Free' ? ' is-up' : ''}">${escapeHtml(preview.feeBanner)}</p>` : ''}
      <button type="button" class="dex-sign" data-dex-sign ${s.configured && s.account && !blocked && !reserveBlocked ? '' : 'disabled'}>${escapeHtml(signLabel)}</button>
      ${signNote ? `<p class="dex-note">${signNote}</p>` : ''}
    </div>`;
  }

  function accountAddressForTx(): string {
    return xamanState().account ?? watchAddress() ?? '';
  }

  function tokenPill(asset: Asset, selectName?: string, choices?: Asset[]): string {
    if (selectName && choices) {
      const opts = choices.map((a) => `<option value="${escapeHtml(assetKey(a))}"${assetKey(a) === assetKey(asset) ? ' selected' : ''}>${escapeHtml(code(a))}</option>`).join('');
      return `<label class="token-pill"><select name="${selectName}">${opts}</select></label>`;
    }
    return `<span class="token-pill"><span class="token-mark">${escapeHtml(code(asset).slice(0, 1))}</span>${escapeHtml(code(asset))}<span class="chev" aria-hidden="true">▾</span></span>`;
  }

  function amountCard(label: string, name: string, asset: Asset, balance: number | null, extra = '', selectName?: string, choices?: Asset[]): string {
    return `<div class="pay-card">
      <div class="pay-label">${escapeHtml(label)}</div>
      <div class="pay-row"><input name="${name}" inputmode="decimal" autocomplete="off" placeholder="0" /><span class="pay-unit">${escapeHtml(code(asset))}</span>${tokenPill(asset, selectName, choices)}</div>
      <div class="pay-bal">${escapeHtml(t('dex.balance'))}: ${balance == null ? '—' : fmt(balance)}</div>
      ${extra}
    </div>`;
  }

  function tradeHtml(): string {
    const payAsset = side === 'buy' ? quote : base;
    const recvAsset = side === 'buy' ? base : quote;
    const s = book ? spread(book) : { bid: null, ask: null };
    const ref = side === 'buy' ? s.ask : s.bid;
    const priceCard = orderType === 'limit'
      ? `<div class="pay-card"><div class="pay-label">${escapeHtml(t('dex.price'))} (${escapeHtml(code(quote))})</div><div class="pay-row"><input name="price" inputmode="decimal" autocomplete="off" value="${ref != null ? formatAmountInput(ref, 8) : ''}" /></div></div>`
      : '<input type="hidden" name="slip" value="0.5" />';
    return `<form class="trade-form" data-dex-form="trade" novalidate>
      <div class="trade-side"><button type="button" data-side="buy" class="${side === 'buy' ? 'is-on' : ''}">${escapeHtml(t('dex.buy'))} ${escapeHtml(code(base))}</button><button type="button" data-side="sell" class="${side === 'sell' ? 'is-on' : ''}">${escapeHtml(t('dex.sell'))} ${escapeHtml(code(base))}</button></div>
      <div class="trade-mode"><button type="button" data-otype="limit" class="${orderType === 'limit' ? 'is-on' : ''}">${escapeHtml(t('dex.limit'))}</button><button type="button" data-otype="market" class="${orderType === 'market' ? 'is-on' : ''}">${escapeHtml(t('dex.market'))}</button></div>
      <div class="pay-stack">
        ${amountCard(t('dex.youPay'), 'pay', payAsset, balanceOf(payAsset))}
        <button type="button" class="flip-btn" data-flip aria-label="${escapeHtml(t('dex.flip'))}">⇅</button>
        ${amountCard(t('dex.youReceive'), 'receive', recvAsset, balanceOf(recvAsset))}
        ${priceCard}
      </div>
      <div class="trade-sum" data-trade-sum></div>
      <button type="button" class="dex-sign-main" data-sign-main>${escapeHtml(t('dex.sign'))}</button>
      <p class="dex-custody">${escapeHtml(t('dex.footNote'))}</p>
      ${previewHtml()}
    </form>`;
  }

  function swapAssets(): Asset[] {
    const list: Asset[] = [{ currency: NATIVE[ledger] }];
    for (const a of [base, quote]) if (!isNative(a, ledger)) list.push(a);
    if (account) for (const l of account.lines) if (l.value > 0 && !list.some((x) => x.issuer === l.issuer && x.currency === l.currency)) list.push({ currency: l.currency, issuer: l.issuer });
    return list;
  }

  function assetKey(a: Asset): string {
    return a.issuer ? `${a.currency}.${a.issuer}` : a.currency;
  }

  function assetFromKey(key: string): Asset {
    const [currency, issuer] = key.split('.');
    return issuer ? { currency: currency!, issuer } : { currency: currency! };
  }

  function issuedStatus(a: Asset): 'verified' | 'unverified' | 'impersonation' {
    if (isNative(a, ledger) || !a.issuer) return 'unverified';
    return verifyToken({ currencyCode: a.currency, issuer: a.issuer });
  }

  function swapSelection(form: HTMLFormElement | null): { from: Asset; to: Asset } {
    const fromEl = form?.querySelector<HTMLSelectElement>('[name="from"]');
    const toEl = form?.querySelector<HTMLSelectElement>('[name="to"]');
    return {
      from: fromEl?.value ? assetFromKey(fromEl.value) : quote,
      to: toEl?.value ? assetFromKey(toEl.value) : base,
    };
  }

  function swapRiskBlocked(form: HTMLFormElement | null = body.querySelector('[data-dex-form="swap"]')): boolean {
    const { from, to } = swapSelection(form);
    const bad = issuedStatus(from) === 'impersonation' || issuedStatus(to) === 'impersonation';
    return bad && !riskAccepted;
  }

  function swapRiskHtml(from: Asset, to: Asset): string {
    const bad = issuedStatus(from) === 'impersonation' || issuedStatus(to) === 'impersonation';
    const marks = [from, to]
      .map((a) => verificationBadge(issuedStatus(a)))
      .filter(Boolean)
      .join(' ');
    if (!bad) return marks;
    return `${marks}<p class="rwa-banner" role="alert">This token uses a known name, but the issuer is not the verified one. It may be a scam.</p>
      <label class="rwa-ack"><input type="checkbox" data-rwa-ack ${riskAccepted ? 'checked' : ''}/> I understand the risk</label>`;
  }

  /** Quote per base from the book: asks when paying the quote, bids when paying the base. */
  function bookUnitPrice(from: Asset, to: Asset): number | null {
    if (!book) return null;
    const s = spread(book);
    if (assetKey(from) === assetKey(quote) && assetKey(to) === assetKey(base)) return s.ask;
    if (assetKey(from) === assetKey(base) && assetKey(to) === assetKey(quote)) return s.bid;
    if (s.bid != null && s.ask != null) return (s.bid + s.ask) / 2;
    return s.ask ?? s.bid;
  }

  function referralLine(account: string): string | null {
    const ref = loadReferral();
    if (!ref || ref === account) return null;
    return `Referral: ${Math.round(REFERRAL_SHARE * 100)}% of the Swapwick fee goes to ${ref}`;
  }

  function feeUsd(chargedXrp: number, rate: number): number | null {
    if (!(chargedXrp > 0)) return 0;
    if (!(rate > 0)) return null;
    if (code(base) === 'XRP' && code(quote) === 'RLUSD') return chargedXrp * rate;
    if (code(base) === 'RLUSD' && code(quote) === 'XRP') return chargedXrp / rate;
    return null;
  }

  function xrpNotional(from: Asset, pay: number, to: Asset, receive: number, unit: number | null): number {
    if (!(pay > 0)) return 0;
    if (isNative(from, ledger)) return pay;
    if (isNative(to, ledger) && receive > 0) return receive;
    if (isNative(quote, ledger) && unit != null && unit > 0 && assetKey(from) === assetKey(base)) return pay * unit;
    if (isNative(base, ledger) && unit != null && unit > 0 && assetKey(from) === assetKey(quote)) return pay / unit;
    return 0;
  }

  function swapHtml(): string {
    const list = swapAssets();
    const from = quote;
    const to = base;
    const chips = [25, 50, 100].map((n) => `<button type="button" data-chip="${n}" class="${n === 100 ? 'is-max' : ''}">${n === 100 ? 'MAX' : `${n}%`}</button>`).join('');
    return `<form class="trade-form" data-dex-form="swap" novalidate>
      <div data-dex-risk>${swapRiskHtml(from, to)}</div>
      <div class="pay-stack">
        ${amountCard(t('dex.youPay'), 'pay', from, balanceOf(from), `<div class="pay-chips">${chips}</div>`, 'from', list)}
        <button type="button" class="flip-btn" data-swap-flip aria-label="${escapeHtml(t('dex.flip'))}">⇅</button>
        ${amountCard(t('dex.youReceive'), 'receive', to, balanceOf(to), '', 'to', list)}
      </div>
      <p class="dex-route" data-dex-quote></p>
      <div class="trade-sum" data-dex-fees></div>
      <label class="slip-edit">${escapeHtml(t('dex.slippage'))} <input name="slip" inputmode="decimal" value="0.5" /></label>
      <button type="button" class="dex-sign-main" data-sign-main ${swapRiskBlocked() ? 'disabled' : ''}>${escapeHtml(t('dex.sign'))}</button>
      <p class="dex-custody">${escapeHtml(t('dex.footNote'))}</p>
      ${previewHtml()}
    </form>`;
  }

  function paintSwapQuote(form: HTMLFormElement): void {
    const { from, to } = swapSelection(form);
    const payEl = form.querySelector<HTMLInputElement>('[name="pay"]');
    const receiveEl = form.querySelector<HTMLInputElement>('[name="receive"]');
    if (payEl) normalizeDecimalInput(payEl);
    if (receiveEl) normalizeDecimalInput(receiveEl);
    const pay = num(payEl);
    const unit = bookUnitPrice(from, to);
    let receive = num(receiveEl);
    const payingQuote = assetKey(from) === assetKey(quote) && assetKey(to) === assetKey(base);
    const payingBase = assetKey(from) === assetKey(base) && assetKey(to) === assetKey(quote);
    const active = document.activeElement;
    if (unit != null && unit > 0 && payEl && receiveEl && (payingQuote || payingBase)) {
      if (active === receiveEl) {
        const got = num(receiveEl);
        const back = payingQuote ? got * unit : got / unit;
        if (got > 0 && Number.isFinite(back) && back > 0) payEl.value = formatAmountInput(back, 8);
        else if (!(got > 0)) payEl.value = '';
        receive = got;
      } else {
        const out = payingQuote ? pay / unit : pay * unit;
        if (pay > 0 && Number.isFinite(out) && out > 0) {
          receiveEl.value = formatAmountInput(out, 8);
          receive = out;
        } else if (!(pay > 0)) receiveEl.value = '';
      }
    }
    const quoteEl = form.querySelector<HTMLElement>('[data-dex-quote]');
    if (quoteEl) {
      quoteEl.textContent = unit != null ? `Book price: ${fmt(unit, 8)} ${code(quote)} / ${code(base)}` : book ? 'Book price: —' : 'Book price: loading';
    }
    const notional = xrpNotional(from, pay, to, receive, unit);
    const fees = ledger === 'xahau' ? { chargedXrp: 0, bps: 0 } : calcSwapFees(notional, 1, swapOrder);
    const feeText = ledger === 'xahau' || !(fees.chargedXrp > 0) ? '0%' : `${fmt(fees.chargedXrp, 8)} XRP`;
    const net = networkFeeLabel(NETWORK_FEE_DROPS);
    const total = pay > 0 ? `${fmt(pay)} ${code(from)} + ${feeText} + ${net}` : `— + ${feeText} + ${net}`;
    const feesEl = form.querySelector<HTMLElement>('[data-dex-fees]');
    if (feesEl) {
      feesEl.innerHTML = `<dt>${escapeHtml(t('dex.networkFee'))}</dt><dd>${escapeHtml(net)}</dd><dt>${escapeHtml(t('dex.swapwickFee'))}</dt><dd>${escapeHtml(feeText)}</dd><dt>${escapeHtml(t('dex.total'))}</dt><dd>${escapeHtml(total)}</dd>`;
    }
    const button = form.querySelector<HTMLButtonElement>('[data-dex-swap]');
    if (button) button.disabled = swapRiskBlocked(form);
    const sign = body.querySelector<HTMLButtonElement>('[data-dex-sign]');
    if (sign && preview?.orderType !== 'other') sign.disabled = swapRiskBlocked(form) || !walletSession().address;
  }

  function refreshSwapRisk(form: HTMLFormElement): void {
    const { from, to } = swapSelection(form);
    const host = form.querySelector<HTMLElement>('[data-dex-risk]');
    if (host) host.innerHTML = swapRiskHtml(from, to);
    paintSwapQuote(form);
  }

  function ammHtml(): string {
    if (ledger !== 'xrpl') return `<p class="dex-muted">${escapeHtml(t('dex.noAmmXahau'))}</p>`;
    if (!amm && !ammErr) return `<p class="dex-muted">${escapeHtml(t('dex.loading'))}</p>`;
    if (!amm) return `<p class="dex-muted">${escapeHtml(ammErr)}</p>`;
    const price = amm.reserveA > 0 ? amm.reserveB / amm.reserveA : 0;
    const lp = account?.lines.find((l) => l.issuer === amm!.account && l.currency === amm!.lpCurrency)?.value ?? 0;
    const share = amm.lpSupply > 0 ? lp / amm.lpSupply : 0;
    return `<dl class="dex-dl">
      <dt>${escapeHtml(t('dex.pool'))}</dt><dd>${fmt(amm.reserveA)} ${escapeHtml(code(base))} + ${fmt(amm.reserveB)} ${escapeHtml(code(quote))}</dd>
      <dt>${escapeHtml(t('dex.price'))}</dt><dd>${fmt(price)} ${escapeHtml(code(quote))}</dd>
      <dt>${escapeHtml(t('dex.fee'))}</dt><dd>${amm.fee.toFixed(3)}%</dd>
      <dt>LP</dt><dd>${fmt(lp)} (${(share * 100).toFixed(4)}%)</dd>
    </dl>
    <form class="dex-form" data-dex-form="amm-deposit" novalidate>
      <h3>${escapeHtml(t('dex.deposit'))}</h3>
      <label>${escapeHtml(code(base))} <input name="a" inputmode="decimal" autocomplete="off" /></label>
      <label>${escapeHtml(code(quote))} <input name="b" inputmode="decimal" autocomplete="off" placeholder="${escapeHtml(t('dex.autoRatio'))}" /></label>
      <button type="submit" class="dex-go">${escapeHtml(t('dex.review'))}</button>
    </form>
    <form class="dex-form" data-dex-form="amm-withdraw" novalidate>
      <h3>${escapeHtml(t('dex.withdraw'))}</h3>
      <label>LP <input name="lp" inputmode="decimal" autocomplete="off" placeholder="${escapeHtml(t('dex.allLp'))}" /></label>
      <button type="submit" class="dex-go">${escapeHtml(t('dex.review'))}</button>
    </form>${previewHtml()}`;
  }

  let offersHtml = '';
  let historyHtml = '';

  const ACCT_TABS: { id: AcctTab; key: string; icon: string }[] = [
    { id: 'tokens', key: 'acct.tokens', icon: '<circle cx="8" cy="8" r="5"/>' },
    { id: 'pnl', key: 'acct.pnl', icon: '<path d="M2 12l4-4 3 3 5-6"/>' },
    { id: 'pools', key: 'acct.pools', icon: '<path d="M3 11c2-4 8-4 10 0M3 8c2-4 8-4 10 0"/>' },
    { id: 'nft', key: 'acct.nft', icon: '<rect x="3" y="3" width="10" height="10" rx="2"/>' },
    { id: 'orders', key: 'acct.orders', icon: '<path d="M3 4h10M3 8h10M3 12h6"/>' },
    { id: 'history', key: 'acct.history', icon: '<circle cx="8" cy="8" r="5"/><path d="M8 5v3l2 2"/>' },
  ];

  function acctPills(): string {
    const buttons = ACCT_TABS.map((item) => {
      const on = item.id === acctTab;
      return `<button type="button" role="tab" data-acct="${item.id}" class="${on ? 'is-on' : ''}" aria-selected="${on ? 'true' : 'false'}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6">${item.icon}</svg><span>${escapeHtml(t(item.key))}</span></button>`;
    }).join('');
    return `<div class="acct-pills" role="tablist">${buttons}</div>`;
  }

  function tokenXrpPrice(currency: string, issuer?: string): number | null {
    const name = decodeXrplCurrency(currency);
    if (name === NATIVE[ledger] || name === 'XRP') return 1;
    if (!book) return null;
    const s = spread(book);
    const mid = s.bid != null && s.ask != null ? (s.bid + s.ask) / 2 : (s.ask ?? s.bid);
    if (mid == null || !(mid > 0)) return null;
    if (code(base) === name && (!issuer || base.issuer === issuer) && isNative(quote, ledger)) return mid;
    if (code(quote) === name && quote.issuer === issuer && isNative(base, ledger)) return 1 / mid;
    return null;
  }

  function holdingsTable(): string {
    if (!account) return '';
    type Row = { currency: string; issuer: string; name: string; amount: number; price: number | null; xrp: number | null; pnl: number | null; roi: number | null };
    const rows: Row[] = [{
      currency: NATIVE[ledger],
      issuer: '',
      name: NATIVE[ledger],
      amount: account.native,
      price: 1,
      xrp: account.native,
      pnl: null,
      roi: null,
    }];
    for (const line of account.lines) {
      const name = decodeXrplCurrency(line.currency);
      const price = tokenXrpPrice(line.currency, line.issuer);
      const hit = latestPnlReport()?.tokens.find((token) => token.currency === name && token.issuer === (line.issuer ?? ''));
      rows.push({
        currency: line.currency,
        issuer: line.issuer ?? '',
        name,
        amount: line.value,
        price,
        xrp: price != null ? line.value * price : null,
        pnl: hit ? hit.realizedXrp + hit.unrealizedXrp : null,
        roi: hit?.roiPct ?? null,
      });
    }
    const visible = rows.filter((row) => !hideZero || row.amount !== 0);
    const known = visible.reduce((sum, row) => sum + (row.xrp ?? 0), 0);
    const dir = holdDir === 'asc' ? 1 : -1;
    visible.sort((a, b) => {
      const pick = (row: Row) => holdSort === 'token' ? row.name : holdSort === 'price' ? (row.price ?? -1) : holdSort === 'pnl' ? (row.pnl ?? -1e18) : holdSort === 'share' ? (row.xrp ?? -1) : (row.xrp ?? -1);
      const av = pick(a);
      const bv = pick(b);
      if (typeof av === 'string' && typeof bv === 'string') return av.localeCompare(bv) * dir;
      return ((av as number) - (bv as number)) * dir;
    });
    const pages = Math.max(1, Math.ceil(visible.length / holdPageSize));
    if (holdPage >= pages) holdPage = 0;
    const slice = visible.slice(holdPage * holdPageSize, holdPage * holdPageSize + holdPageSize);
    const cards = slice.map((row) => {
      const share = known > 0 && row.xrp != null ? (row.xrp / known) * 100 : 0;
      const pnlClass = row.pnl == null ? '' : row.pnl >= 0 ? 'up' : 'down';
      const key = row.issuer ? `${row.currency}.${row.issuer}` : row.currency;
      const worth = row.xrp == null ? '—' : `${fmt(row.xrp)} XRP`;
      const pnlText = row.pnl == null ? '—' : `${row.pnl >= 0 ? '+' : ''}${fmt(row.pnl)} XRP`;
      const roiText = row.roi == null ? '' : `${row.roi >= 0 ? '+' : ''}${row.roi.toFixed(1)}%`;
      const iconId = row.issuer ? `gt:${ledger}:${row.currency}.${row.issuer}_${NATIVE[ledger] === 'XAH' ? 'XAH' : 'XRP'}` : NATIVE[ledger];
      return `<article class="hold-card">
        ${assetIconHtml('dex', iconId, row.name)}
        <div>
          <strong>${escapeHtml(row.name)}</strong>
          <span class="dex-muted">${escapeHtml(row.issuer ? short(row.issuer) : NATIVE[ledger])}</span>
          <p>${escapeHtml(t('acct.worth'))}: ${worth}</p>
          <span class="dex-muted">${fmt(row.amount)} ${escapeHtml(row.name)}</span>
          <span class="hold-bar" title="${share.toFixed(1)}%"><i style="width:${Math.min(100, share)}%"></i></span>
        </div>
        <div class="hold-side ${pnlClass}">
          <span>${escapeHtml(t('acct.pnlCol'))}</span>
          <strong>${pnlText}</strong>
          <span>${roiText}</span>
          <span class="hold-actions">
            <button type="button" data-hold-swap="${escapeHtml(key)}" aria-label="${escapeHtml(t('acct.swap'))}">⇄</button>
            <button type="button" data-hold-chart="${escapeHtml(key)}" aria-label="${escapeHtml(t('acct.chart'))}">▦</button>
          </span>
        </div>
      </article>`;
    }).join('');
    return `<div class="hold-head"><label><input type="checkbox" data-hide-zero ${hideZero ? 'checked' : ''}/> ${escapeHtml(t('acct.hideZero'))}</label></div>
      <div class="hold-cards">${cards || `<p class="dex-muted">${escapeHtml(t('dex.none'))}</p>`}</div>
      <div class="hold-page"><span>${holdPage + 1} / ${pages}</span><button type="button" data-hold-page="-1" ${holdPage === 0 ? 'disabled' : ''}>‹</button><button type="button" data-hold-page="1" ${holdPage + 1 >= pages ? 'disabled' : ''}>›</button></div>`;
  }

  function accountCard(): string {
    if (!account) return '';
    let worth = account.native;
    for (const line of account.lines) {
      const price = tokenXrpPrice(line.currency, line.issuer);
      if (price != null) worth += line.value * price;
    }
    const pnl = latestPnlReport()?.totalPnlXrp ?? null;
    const pnlClass = pnl == null ? '' : pnl >= 0 ? 'up' : 'down';
    const pnlText = pnl == null ? '—' : `${pnl >= 0 ? '+' : ''}${fmt(pnl)} XRP`;
    const addr = watchAddress();
    return `<section class="acct-card">
      <button type="button" class="acct-addr" data-copy-addr="${escapeHtml(addr)}">${escapeHtml(short(addr))}</button>
      <p class="acct-worth">${escapeHtml(t('acct.worth'))}: <strong>${fmt(worth)} XRP</strong></p>
      <p class="acct-gain ${pnlClass}">${escapeHtml(t('acct.gain'))}: ${pnlText}</p>
    </section>`;
  }

  function accountHtml(): string {
    const addr = watchAddress();
    const top = `<form class="dex-form dex-watch" data-dex-form="watch" novalidate>
      <label>${escapeHtml(t('dex.address'))} <input name="addr" value="${escapeHtml(addr)}" placeholder="r…" autocomplete="off" spellcheck="false" /></label>
      <button type="submit">${escapeHtml(t('dex.show'))}</button>
    </form>${acctPills()}`;
    if (!CLASSIC_ADDRESS_RE.test(addr)) return `${top}<p class="dex-muted">${escapeHtml(t('dex.addressHint'))}</p>`;
    if (accountErr) return `${top}<p class="dex-warn">${escapeHtml(accountErr)}</p>`;
    if (!account) return `${top}<p class="dex-muted">${escapeHtml(t('dex.loading'))}</p>${acctTab === 'pnl' ? '<div id="acct-pnl-slot"></div>' : ''}`;
    if (!account.exists) return `${top}<p class="dex-muted">${escapeHtml(t('dex.notActivated'))}</p>`;
    const need = [base, quote].filter((a) => !hasLine(a));
    const addLine = need
      .map((a) => `<button type="button" class="dex-mini" data-trust-add="${escapeHtml(assetKey(a))}">${escapeHtml(t('dex.addLine', { code: code(a) }))}</button>`)
      .join(' ');
    const lp = amm
      ? account.lines.find((l) => l.issuer === amm!.account && l.currency === amm!.lpCurrency)
      : account.lines.find((l) => l.currency.length > 12);
    let section = '';
    if (acctTab === 'tokens') {
      section = `${addLine ? `<p>${addLine}</p>` : ''}${holdingsTable()}`;
    } else if (acctTab === 'pnl') {
      section = '<div id="acct-pnl-slot"></div>';
    } else if (acctTab === 'pools') {
      section = lp
        ? `<p>${escapeHtml(decodeXrplCurrency(lp.currency))} <strong>${fmt(lp.value)}</strong> <span class="dex-muted">${escapeHtml(short(lp.issuer ?? ''))}</span></p>`
        : `<p class="dex-muted">${escapeHtml(t('acct.noPools'))}</p>`;
    } else if (acctTab === 'nft') {
      section = `<p class="dex-muted">${escapeHtml(t('acct.noNft'))}</p>`;
    } else if (acctTab === 'orders') {
      section = `<div data-dex-offers>${offersHtml || `<p class="dex-muted">${escapeHtml(t('dex.loading'))}</p>`}</div>`;
    } else {
      section = `<div data-dex-history>${historyHtml || `<p class="dex-muted">${escapeHtml(t('dex.loading'))}</p>`}</div>`;
    }
    return `${top}${accountCard()}${section}${previewHtml()}`;
  }

  let pnlHome: { parent: Node; next: ChildNode | null } | null = null;
  function parkPnl(into: HTMLElement | null): void {
    const pnl = document.querySelector<HTMLElement>('#wallet-pnl');
    if (!pnl) return;
    if (!pnlHome && pnl.parentNode) pnlHome = { parent: pnl.parentNode, next: pnl.nextSibling };
    if (into) {
      into.append(pnl);
      pnl.classList.add('is-in-account');
      pnl.classList.remove('is-collapsed');
      const inner = pnl.querySelector<HTMLElement>('#wallet-pnl-body');
      if (inner) inner.hidden = false;
      pnl.querySelector('#wallet-pnl-toggle')?.setAttribute('aria-expanded', 'true');
    } else if (pnl.classList.contains('is-in-account') && pnlHome) {
      pnl.classList.remove('is-in-account');
      pnlHome.parent.insertBefore(pnl, pnlHome.next);
    }
  }

  async function loadOffersAndHistory(): Promise<void> {
    const addr = watchAddress();
    if (!CLASSIC_ADDRESS_RE.test(addr) || !account?.exists) return;
    const [offers, history] = await Promise.allSettled([fetchOpenOffers(ledger, addr), fetchHistory(ledger, addr)]);
    if (offers.status === 'fulfilled') {
      offersHtml = offers.value.length
        ? `<table class="dex-table"><tbody>${offers.value
            .map(
              (o) => `<tr><td>${escapeHtml(t('dex.give'))} ${fmt(o.gets.value)} ${escapeHtml(decodeXrplCurrency(o.gets.currency))}<br>${escapeHtml(t('dex.get'))} ${fmt(o.pays.value)} ${escapeHtml(decodeXrplCurrency(o.pays.currency))}</td><td><button type="button" class="dex-mini" data-cancel="${o.seq}">${escapeHtml(t('dex.cancel'))}</button></td></tr>`,
            )
            .join('')}</tbody></table>`
        : `<p class="dex-muted">${escapeHtml(t('dex.none'))}</p>`;
    } else offersHtml = `<p class="dex-warn">${escapeHtml(String(offers.reason))}</p>`;
    if (history.status === 'fulfilled') {
      historyHtml = history.value.length
        ? `<table class="dex-table"><tbody>${history.value
            .map(
              (h) => `<tr><td>${escapeHtml(h.type)}<br><span class="dex-muted">${h.time ? new Date(h.time * 1000).toLocaleString() : ''}</span></td><td>${escapeHtml(h.summary)}</td><td class="${h.result === 'tesSUCCESS' ? 'ok' : 'bad'}"><a href="${explorerTxUrl(ledger, h.hash)}" target="_blank" rel="noopener noreferrer">${escapeHtml(h.result === 'tesSUCCESS' ? '✓' : h.result)}</a></td></tr>`,
            )
            .join('')}</tbody></table>`
        : `<p class="dex-muted">${escapeHtml(t('dex.none'))}</p>`;
    } else historyHtml = `<p class="dex-warn">${escapeHtml(String(history.reason))}</p>`;
    if (tab === 'account') render();
  }

  function render(): void {
    paintStatic();
    let html = '';
    if (tab === 'book') html = bookHtml();
    else if (tab === 'trade') html = tradeHtml();
    else if (tab === 'swap') html = swapHtml();
    else if (tab === 'amm') html = ammHtml();
    else html = accountHtml();
    // Keep what the user typed across refreshes of the same form.
    parkPnl(null);
    const kept = new Map<string, string>();
    body.querySelectorAll<HTMLInputElement | HTMLSelectElement>('form [name]').forEach((el) => kept.set(`${el.form?.dataset.dexForm}:${el.name}`, el.value));
    body.innerHTML = html;
    body.querySelectorAll<HTMLInputElement | HTMLSelectElement>('form [name]').forEach((el) => {
      const v = kept.get(`${el.form?.dataset.dexForm}:${el.name}`);
      if (v !== undefined && v !== '') el.value = v;
    });
    if (tab === 'book') {
      paintBook();
      drawDepth();
    }
    if (tab === 'trade') updateEstimate();
    if (tab === 'swap') {
      const swapForm = body.querySelector<HTMLFormElement>('[data-dex-form="swap"]');
      if (swapForm) paintSwapQuote(swapForm);
    }
    if (tab === 'account') hydrateAssetIcons(body);
    parkPnl(tab === 'account' && acctTab === 'pnl' ? body.querySelector<HTMLElement>('#acct-pnl-slot') : null);
  }

  function updateEstimate(): void {
    const form = body.querySelector<HTMLFormElement>('[data-dex-form="trade"]');
    const out = body.querySelector<HTMLElement>('[data-dex-est]');
    if (!form) return;
    const payEl = form.querySelector<HTMLInputElement>('[name="pay"]');
    const recvEl = form.querySelector<HTMLInputElement>('[name="receive"]');
    if (payEl) normalizeDecimalInput(payEl);
    if (recvEl) normalizeDecimalInput(recvEl);
    const pay = num(payEl);
    const priceIn = num(form.querySelector('[name="price"]'));
    const unit = side === 'buy' ? (book ? spread(book).ask : null) : (book ? spread(book).bid : null);
    const price = orderType === 'limit' && priceIn > 0 ? priceIn : unit;
    const active = document.activeElement;
    if (price && price > 0 && payEl && recvEl) {
      if (active === recvEl) {
        const got = num(recvEl);
        const back = side === 'sell' ? got / price : got * price;
        payEl.value = got > 0 && Number.isFinite(back) && back > 0 ? formatAmountInput(back, 8) : '';
      } else if (active === payEl) {
        const got = side === 'sell' ? pay * price : pay / price;
        recvEl.value = pay > 0 && Number.isFinite(got) && got > 0 ? formatAmountInput(got, 8) : '';
      }
    }
    const payNow = num(payEl);
    const size = side === 'sell' ? payNow : price && price > 0 ? payNow / price : NaN;
    const sum = form.querySelector<HTMLElement>('[data-trade-sum]');
    if (sum) {
      const notional = side === 'buy' ? payNow : (price && size > 0 ? size * price : 0);
      const bps = ledger === 'xahau' || orderType !== 'market' ? 0 : 20;
      const fee = notional > 0 ? (notional * bps) / 10_000 : 0;
      const minGet = size > 0 ? size * (orderType === 'market' ? 0.995 : 1) : 0;
      const impact = book && price ? priceImpactPct(side === 'buy' ? (spread(book).ask ?? price) : (spread(book).bid ?? price), price) : 0;
      sum.innerHTML = [
        `<div><span>${escapeHtml(t('dex.rate'))}</span><strong>1 ${escapeHtml(code(base))} = ${price ? fmt(price, 8) : '—'} ${escapeHtml(code(quote))}</strong></div>`,
        `<div><span>${escapeHtml(t('dex.swapwickFee'))}</span><strong>${bps ? `0.20% (${fmt(fee, 6)} XRP)` : '0%'}</strong></div>`,
        `<div><span>${escapeHtml(t('dex.impact'))}</span><strong>${impact.toFixed(2)}%</strong></div>`,
        `<div><span>${escapeHtml(t('dex.minReceive'))}</span><strong>${size > 0 ? `${fmt(minGet)} ${escapeHtml(code(side === 'buy' ? base : quote))}` : '—'}</strong></div>`,
      ].join('');
    }
    if (!(size > 0) || !out) return;
    if (orderType === 'limit') {
      const limitPrice = num(form.querySelector('[name="price"]'));
      out.textContent = limitPrice > 0 ? `${t('dex.total')}: ${fmt(size * limitPrice)} ${code(quote)}` : '';
      return;
    }
    const fill = book ? estimateFill(book, side, size) : null;
    out.textContent = fill
      ? `≈ ${fmt(fill.cost)} ${code(quote)} · ${t('dex.avgPrice')} ${fmt(fill.avgPrice)}${fill.partial ? ` · ${t('dex.partial', { n: fmt(fill.filled) })}` : ''}`
      : t('dex.emptyBook');
  }

  /* ---------------- previews ---------------- */

  function requireAccount(): string | null {
    const addr = accountAddressForTx();
    if (!CLASSIC_ADDRESS_RE.test(addr)) {
      preview = null;
      signNote = escapeHtml(t('dex.needAddress'));
      render();
      return null;
    }
    return addr;
  }

  function setPreview(tx: TxJson, summary: string[], warn: string[] = [], meta?: { fee: FeeInstruction | null; orderType: SwapOrderType | 'amm' | 'other'; feeBanner?: string | null }): void {
    for (const a of [base, quote]) if (!hasLine(a) && /OfferCreate|Payment|AMMDeposit/.test(tx.TransactionType)) warn.push(t('dex.needLine', { code: code(a) }));
    if (ledger === 'xahau') summary.push(t('dex.netXahau'));
    preview = { tx, summary, warn, fee: meta?.fee ?? null, orderType: meta?.orderType ?? 'other', feeBanner: meta?.feeBanner ?? null };
    signNote = '';
    render();
    body.querySelector('.dex-preview')?.scrollIntoView({ block: 'nearest' });
  }

  function previewBookLimit(form: HTMLFormElement): void {
    const addr = requireAccount();
    if (!addr || !bookPick) {
      signNote = escapeHtml('Pick a price in the book.');
      render();
      return;
    }
    if (unreadableAmount(form, ['size'])) {
      signNote = escapeHtml(t('dex.badAmount'));
      render();
      return;
    }
    const size = num(form.querySelector('[name="size"]'));
    try {
      const tx = buildOffer({ ledger, account: addr, side: bookPick.side, base, quote, size, price: bookPick.price, type: 'limit' });
      const verb = bookPick.side === 'buy' ? t('dex.buy') : t('dex.sell');
      setPreview(
        tx,
        [
          `${verb} ${fmt(size)} ${code(base)} limit`,
          `${t('dex.price')}: ${fmt(bookPick.price, 8)} ${code(quote)}`,
          'Swapwick fee: 0% Free',
          networkFeeLabel(NETWORK_FEE_DROPS),
        ],
        [],
        { fee: null, orderType: 'limit', feeBanner: '0% Free' },
      );
    } catch (err) {
      signNote = escapeHtml(err instanceof Error ? err.message : String(err));
      render();
    }
  }

  async function previewTrade(form: HTMLFormElement): Promise<void> {
    const addr = requireAccount();
    if (!addr) return;
    if (unreadableAmount(form, orderType === 'limit' ? ['pay', 'price', 'receive'] : ['pay', 'receive'])) {
      signNote = escapeHtml(t('dex.badAmount'));
      render();
      return;
    }
    const pay = num(form.querySelector('[name="pay"]'));
    let price: number;
    const warn: string[] = [];
    if (orderType === 'limit') price = num(form.querySelector('[name="price"]'));
    else {
      const slip = Math.max(0, Math.min(50, num(form.querySelector('[name="slip"]')) || 0.5)) / 100;
      const guess = book ? (side === 'buy' ? spread(book).ask : spread(book).bid) : null;
      const sizeGuess = side === 'sell' ? pay : guess && guess > 0 ? pay / guess : NaN;
      const fill = book && sizeGuess > 0 ? estimateFill(book, side, sizeGuess) : null;
      if (!fill) {
        signNote = escapeHtml(t('dex.emptyBook'));
        render();
        return;
      }
      if (fill.partial) warn.push(t('dex.partial', { n: fmt(fill.filled) }));
      price = side === 'buy' ? fill.worstPrice * (1 + slip) : fill.worstPrice * (1 - slip);
    }
    const size = side === 'sell' ? pay : price > 0 ? pay / price : NaN;
    try {
      const tx = buildOffer({ ledger, account: addr, side, base, quote, size, price, type: orderType });
      const verb = side === 'buy' ? t('dex.buy') : t('dex.sell');
      let fee: FeeInstruction | null = null;
      let feeBanner: string | null = null;
      if (orderType === 'market' && ledger !== 'xahau') {
        const payAsset = side === 'buy' ? quote : base;
        const recvAsset = side === 'buy' ? base : quote;
        const receive = side === 'buy' ? size : size * price;
        const paid = side === 'buy' ? pay : size * price;
        const notional = xrpNotional(payAsset, paid, recvAsset, receive, price);
        const fees = calcSwapFees(notional > 0 ? notional : (isNative(payAsset, ledger) ? paid : 0), 1, 'market');
        const trusts = !isNative(payAsset, ledger) && !isNative(recvAsset, ledger) ? await feeWalletTrusts(payAsset) : false;
        const xrpPerPay = isNative(payAsset, ledger) ? 1 : isNative(recvAsset, ledger) && price > 0 ? (side === 'buy' ? 1 / price : price) : null;
        fee = feeInstruction({ orderType: 'market', chargedXrp: fees.chargedXrp, pay: payAsset, receive: recvAsset, feeWalletTrustsPay: trusts, xrpPerPay });
        feeBanner = feeSummary({ bps: fees.bps, amount: fee?.amount ?? 0, currency: fee?.currency ?? 'XRP', usd: null });
      } else if (ledger === 'xahau') {
        fee = null;
        feeBanner = '0%';
      }
      setPreview(
        tx,
        [
          `${verb} ${fmt(size)} ${code(base)} ${orderType === 'market' ? t('dex.market').toLowerCase() : t('dex.limit').toLowerCase()}`,
          `${orderType === 'market' ? t('dex.worstPrice') : t('dex.price')}: ${fmt(price)} ${code(quote)}`,
          `${side === 'buy' ? t('dex.youPayMax') : t('dex.youGetMin')}: ${fmt(size * price)} ${code(quote)}`,
          orderType === 'limit' ? t('dex.limitNote') : t('dex.marketNote'),
          feeBanner ?? t('dex.feeNote'),
        ],
        warn,
        { fee, orderType, feeBanner },
      );
    } catch (err) {
      signNote = escapeHtml(err instanceof Error ? err.message : String(err));
      render();
    }
  }

  async function feeWalletTrusts(asset: Asset): Promise<boolean> {
    if (isNative(asset, ledger) || !asset.issuer || !FEE_WALLET_ADDRESS) return false;
    const net = getDexNetwork(ledger);
    if (!net) return false;
    const res = await ledgerRpc<{ lines?: Array<{ account?: string; currency?: string }> }>(net, 'account_lines', {
      account: FEE_WALLET_ADDRESS,
      ledger_index: 'validated',
      limit: 400,
    });
    return (res.lines ?? []).some((line) => line.account === asset.issuer && decodeXrplCurrency(line.currency ?? '') === code(asset));
  }

  async function previewSwap(form: HTMLFormElement): Promise<void> {
    const addr = walletSession().address ?? requireAccount();
    if (!addr) return;
    if (unreadableAmount(form, ['pay', 'receive', 'slip'])) {
      signNote = escapeHtml(t('dex.badAmount'));
      render();
      return;
    }
    const from = assetFromKey(form.querySelector<HTMLSelectElement>('[name="from"]')!.value);
    const to = assetFromKey(form.querySelector<HTMLSelectElement>('[name="to"]')!.value);
    const pay = num(form.querySelector('[name="pay"]'));
    const receive = num(form.querySelector('[name="receive"]'));
    const slipPct = num(form.querySelector('[name="slip"]'));
    const slip = Number.isFinite(slipPct) && slipPct >= 0 ? Math.min(50, slipPct) / 100 : DEFAULT_SLIPPAGE;
    if (swapRiskBlocked(form)) {
      signNote = escapeHtml('Tick “I understand the risk” before swapping this token.');
      render();
      return;
    }
    if (assetKey(from) === assetKey(to)) {
      signNote = escapeHtml(t('dex.badSwap'));
      render();
      return;
    }
    const unit = bookUnitPrice(from, to);
    const payingQuote = assetKey(from) === assetKey(quote) && assetKey(to) === assetKey(base);
    const payingBase = assetKey(from) === assetKey(base) && assetKey(to) === assetKey(quote);
    const expected = unit ?? (pay > 0 && receive > 0 ? (payingBase ? receive / pay : pay / receive) : NaN);
    if (!(expected > 0)) {
      signNote = escapeHtml(t('dex.emptyBook'));
      render();
      return;
    }
    const offerSide: 'buy' | 'sell' = payingBase ? 'sell' : 'buy';
    const size = payingBase ? (pay > 0 ? pay : receive / expected) : receive > 0 ? receive : pay / expected;
    if (!(size > 0)) {
      signNote = escapeHtml(t('dex.badSwap'));
      render();
      return;
    }
    if (!account && CLASSIC_ADDRESS_RE.test(addr)) await loadAccount();
    const missing = firstMissingTrustline([to, from], ledger, hasLine);
    if (missing) {
      resumeSwap = form;
      setPreview(buildTrustSet(ledger, addr, missing, 1e15), [
        t('dex.addToken'),
        t('dex.addLine', { code: code(missing) }),
        t('dex.reserveNote'),
      ]);
      return;
    }
    resumeSwap = null;
    try {
      const price = executionPrice(offerSide, expected, slip, swapOrder);
      const fill = book ? estimateFill(book, offerSide, size) : null;
      const impact = priceImpactPct(expected, fill?.avgPrice && fill.avgPrice > 0 ? fill.avgPrice : expected);
      const tx = swapOffer({ ledger, account: addr, side: offerSide, base, quote, size, price, type: swapOrder });
      const notional = xrpNotional(from, pay > 0 ? pay : size * expected, to, receive > 0 ? receive : size, expected);
      const onXahau = ledger === 'xahau';
      const fees = onXahau
        ? { bps: 0, chargedXrp: 0 }
        : calcSwapFees(notional > 0 ? notional : size * (isNative(from, ledger) ? 1 : 0), 1, swapOrder);
      const trusts = !onXahau && !isNative(from, ledger) && !isNative(to, ledger) ? await feeWalletTrusts(from) : false;
      const xrpPerPay = isNative(from, ledger) ? 1 : isNative(to, ledger) && expected > 0 ? (payingQuote ? 1 / expected : expected) : null;
      const fee = onXahau
        ? null
        : feeInstruction({
            orderType: swapOrder,
            chargedXrp: fees.chargedXrp,
            pay: from,
            receive: to,
            feeWalletTrustsPay: trusts,
            xrpPerPay,
          });
      const usd = onXahau ? 0 : feeUsd(fees.chargedXrp, expected);
      const banner = onXahau ? '0%' : feeSummary({ bps: fees.bps, amount: fee?.amount ?? 0, currency: fee?.currency ?? 'XRP', usd });
      const payText = `${fmt(pay > 0 ? pay : size * (offerSide === 'buy' ? price : 1))} ${code(from)}`;
      const netLabel = networkFeeLabel(NETWORK_FEE_DROPS);
      const feeAmount = fee ? `${fmt(fee.amount, 8)} ${fee.currency}` : '0 XRP';
      setPreview(
        tx,
        swapPreviewLines({
          pair: code(quote) === 'XRP' || code(quote) === 'XAH' ? code(base) : `${code(base)}/${code(quote)}`,
          amount: `${fmt(size)} ${code(base)}`,
          rate: `${fmt(expected, 8)} ${code(quote)}`,
          priceImpactPct: impact,
          slippagePct: Math.round(slip * 1000) / 10,
          networkFee: netLabel,
          feeLine: banner,
          total: `${payText} + ${feeAmount} + ${netLabel}`,
        }).concat(referralLine(addr) ?? []),
        [],
        { fee, orderType: swapOrder, feeBanner: banner },
      );
    } catch (err) {
      preview = null;
      signNote = escapeHtml(err instanceof Error ? err.message : String(err));
      render();
    }
  }

  function previewDeposit(form: HTMLFormElement): void {
    const addr = requireAccount();
    if (!addr || !amm) return;
    if (unreadableAmount(form, ['a', 'b'])) {
      signNote = escapeHtml(t('dex.badAmount'));
      render();
      return;
    }
    const a = num(form.querySelector('[name="a"]'));
    let b = num(form.querySelector('[name="b"]'));
    if (!(a > 0)) return;
    if (!(b > 0)) b = amm.reserveA > 0 ? (a * amm.reserveB) / amm.reserveA : NaN;
    try {
      const tx = buildAmmDeposit(addr, base, quote, a, b);
      const notional = isNative(base, ledger) ? a : isNative(quote, ledger) ? b : 0;
      const fees = calcAmmDepositFee(notional);
      const fee = feeInstruction({
        orderType: 'amm',
        chargedXrp: fees.chargedXrp,
        pay: isNative(quote, ledger) ? quote : base,
        receive: isNative(quote, ledger) ? base : quote,
        feeWalletTrustsPay: false,
        xrpPerPay: 1,
      });
      const banner = feeSummary({ bps: fees.bps, amount: fee?.amount ?? 0, currency: fee?.currency ?? 'XRP', usd: null });
      setPreview(
        tx,
        [
          `${t('dex.deposit')}: ${fmt(a)} ${code(base)} + ${fmt(b)} ${code(quote)}`,
          t('dex.ammNote'),
          `Swapwick fee: ${banner}`,
          networkFeeLabel(NETWORK_FEE_DROPS),
          ...(referralLine(addr) ? [referralLine(addr)!] : []),
        ],
        [],
        { fee, orderType: 'amm', feeBanner: banner },
      );
    } catch (err) {
      signNote = escapeHtml(err instanceof Error ? err.message : String(err));
      render();
    }
  }

  function previewWithdraw(form: HTMLFormElement): void {
    const addr = requireAccount();
    if (!addr || !amm) return;
    if (unreadableAmount(form, ['lp'])) {
      signNote = escapeHtml(t('dex.badAmount'));
      render();
      return;
    }
    const lp = num(form.querySelector('[name="lp"]'));
    const tx = lp > 0 ? buildAmmWithdraw(addr, base, quote, { lpTokens: lp, lpCurrency: amm.lpCurrency, lpIssuer: amm.lpIssuer }) : buildAmmWithdraw(addr, base, quote, { all: true });
    setPreview(tx, [lp > 0 ? `${t('dex.withdraw')}: ${fmt(lp)} LP` : t('dex.withdrawAll'), t('dex.feeNote')]);
  }

  function txLink(hash: string): string {
    const href = ledger === 'xrpl' ? xrpscanTxUrl(hash) : explorerTxUrl(ledger, hash);
    return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(short(hash))}</a>`;
  }

  async function confirmedResult(hash: string): Promise<string | null> {
    const net = getDexNetwork(ledger);
    if (!net) return null;
    for (let i = 0; i < 5; i++) {
      try {
        const body = await ledgerRpc<{ meta?: { TransactionResult?: string }; validated?: boolean }>(net, 'tx', { transaction: hash, binary: false });
        const result = body.meta?.TransactionResult;
        if (result && body.validated !== false) return result;
      } catch {
        /* not in a validated ledger yet */
      }
      await new Promise((resolve) => window.setTimeout(resolve, 700));
    }
    return null;
  }

  async function sign(): Promise<void> {
    if (!preview) return;
    if (preview.orderType !== 'other' && swapRiskBlocked()) return;
    const pending = preview;
    const net = getDexNetwork(ledger);
    signNote = escapeHtml(t('dex.openXaman'));
    render();
    try {
      let idx = NaN;
      if (net) {
        try {
          const led = await Promise.race([
            ledgerRpc<{ ledger_index?: number; ledger?: { ledger_index?: string | number } }>(net, 'ledger', { ledger_index: 'validated' }),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
          ]);
          idx = Number(led?.ledger_index ?? led?.ledger?.ledger_index);
        } catch {
          idx = NaN;
        }
      }
      const single = Number.isFinite(idx) ? withLastLedger(pending.tx, idx) : pending.tx;
      let tx = single;
      let feeLeft = ledger === 'xahau' ? null : pending.fee;
      const collectsFee = ledger !== 'xahau' && (pending.orderType === 'market' || pending.orderType === 'amm');
      const useBatch = Boolean(collectsFee && pending.fee && batchSupported(walletSession().kind, ledger));
      if (useBatch && pending.fee) {
        const sender = String(tx.Account);
        const stored = loadReferral();
        const referrer = stored && stored !== sender && (await isClassicAddress(stored)) ? stored : null;
        const parts = referralPayments(pending.fee, referrer, sender);
        const inners = [pending.tx, ...parts.map((part) => buildFeePayment(ledger, sender, part.destination, part.fee))];
        let accountSeq: number | null = null;
        if (net) {
          try {
            const info = await ledgerRpc<{ account_data?: { Sequence?: number } }>(net, 'account_info', { account: sender, ledger_index: 'current' });
            const seq = Number(info.account_data?.Sequence);
            if (Number.isInteger(seq) && seq > 0) accountSeq = seq;
          } catch (err) {
            console.error('Batch account sequence lookup failed', err);
          }
        }
        if (accountSeq == null) {
          const message = 'Could not read the account sequence for the Batch transaction';
          console.error(message);
          signNote = escapeHtml(t('dex.batchRejected', { error: message }));
          render();
          return;
        }
        const batch = buildBatch(sender, ledger, inners, accountSeq, NETWORK_FEE_DROPS);
        const problems = batchPayloadErrors(batch);
        if (problems.length) {
          console.error('Batch payload is not signable', problems, batch);
          signNote = escapeHtml(problems.join(' '));
          render();
          return;
        }
        tx = Number.isFinite(idx) ? withLastLedger(batch, idx) : batch;
        feeLeft = null;
      }
      if (account?.exists) {
        const extra = tx.TransactionType === 'TrustSet' ? account.reserveInc : 0;
        const need = nativeOutXrp(tx) + extra;
        const free = spendableNative(account.native, account.reserve);
        if (free + 1e-9 < need) {
          signNote = escapeHtml(`Not enough spendable ${NATIVE[ledger]}. Base reserve ${fmt(account.reserveBase)} + ${fmt(account.reserveInc)} × ${account.ownerCount} objects. Spendable ${fmt(free)}. This step needs ${fmt(need)}.`);
          render();
          return;
        }
      }
      signNote = escapeHtml(t('dex.openXaman'));
      render();
      const openSign = (url: string) => {
        signNote = `${escapeHtml(t('dex.openXaman'))} <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Xaman</a>`;
        render();
      };
      let res: Awaited<ReturnType<typeof signWithWallet>>;
      try {
        res = await signWithWallet(ledger, tx, pending.summary[0] ?? 'Swapwick', openSign);
      } catch (err) {
        const detail = err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err;
        console.error('Xaman error', detail);
        const message = err instanceof Error ? err.message : String(err);
        if (useBatch) {
          signNote = escapeHtml(t('dex.batchRejected', { error: message }));
          render();
          return;
        }
        throw err;
      }
      if (!res.signed || !res.txid) {
        signNote = escapeHtml(t('dex.rejected'));
        render();
        return;
      }
      const engine = res.engineResult ?? (await confirmedResult(res.txid));
      if (pending.tx.TransactionType === 'TrustSet' && resumeSwap && engine === 'tesSUCCESS') {
        const form = resumeSwap;
        resumeSwap = null;
        preview = null;
        signNote = `<div class="dex-result is-up"><p>${escapeHtml(engineReason(engine))}</p><p>${txLink(res.txid)}</p></div>`;
        await refreshAccount();
        await previewSwap(form);
        return;
      }
      const ok = engine === 'tesSUCCESS';
      let note = `<div class="dex-result ${ok ? 'is-up' : 'is-down'}"><p>${escapeHtml(engineReason(engine))}</p><p>${txLink(res.txid)}</p></div>`;
      if (shouldChargeFee(pending.orderType, engine, feeLeft) && feeLeft) {
        signNote = `${note}<br>Approve the Swapwick fee in your wallet`;
        render();
        const feeTx = buildFeePayment(ledger, tx.Account as string, FEE_WALLET_ADDRESS, feeLeft);
        const feeReady = Number.isFinite(idx) ? withLastLedger(feeTx, idx) : feeTx;
        const feeRes = await signWithWallet(ledger, feeReady, `Swapwick fee: ${feeLeft.amount} ${feeLeft.currency}`);
        note += feeRes.signed && feeRes.txid
          ? `<br>Swapwick fee ${escapeHtml(feeLeft.note)} ${txLink(feeRes.txid)}`
          : '<br>Offer filled. The Swapwick fee was not signed.';
      } else if (pending.fee && feeLeft == null && engine === 'tesSUCCESS') {
        note += '<br>Swapwick fee is in this transaction.';
      } else if ((pending.orderType === 'market' || pending.orderType === 'amm') && pending.fee && engine && engine !== 'tesSUCCESS') {
        note += pending.orderType === 'amm' ? '<br>Deposit did not succeed, so no Swapwick fee.' : '<br>No fill, so no Swapwick fee.';
      }
      signNote = note;
      preview = null;
      void refreshAccount();
      void loadBook();
    } catch (err) {
      signNote = escapeHtml(err instanceof Error ? err.message : String(err));
    }
    render();
  }

  async function refreshAccount(): Promise<void> {
    offersHtml = '';
    historyHtml = '';
    account = null;
    accountErr = '';
    if (tab === 'account') render();
    await loadAccount();
    render();
    void loadOffersAndHistory();
    if (tab === 'amm') {
      await loadAmm();
      render();
    }
  }

  /* ---------------- events ---------------- */

  root.addEventListener('click', (ev) => {
    const el = ev.target as HTMLElement;
    const go = el.closest<HTMLButtonElement>('[data-sign-main]');
    if (go) {
      ev.preventDefault();
      if (go.disabled) return;
      const form = go.closest<HTMLFormElement>('form');
      if (!form) return;
      if (form.dataset.dexForm === 'trade') {
        void previewTrade(form).then(() => {
          if (preview) void sign();
        });
      } else if (form.dataset.dexForm === 'swap') {
        void previewSwap(form).then(() => {
          if (preview) void sign();
        });
      }
      return;
    }
    const net = el.closest<HTMLElement>('[data-dex-net]');
    if (net) {
      const id = net.dataset.dexNet as LedgerId;
      if (id !== ledger) opts.onNetwork(id);
      return;
    }
    const sortBtn = el.closest<HTMLButtonElement>('[data-hold-sort]');
    if (sortBtn?.dataset.holdSort) {
      const next = sortBtn.dataset.holdSort as typeof holdSort;
      if (holdSort === next) holdDir = holdDir === 'desc' ? 'asc' : 'desc';
      else {
        holdSort = next;
        holdDir = 'desc';
      }
      holdPage = 0;
      render();
      return;
    }
    const pageBtn = el.closest<HTMLButtonElement>('[data-hold-page]');
    if (pageBtn?.dataset.holdPage) {
      holdPage = Math.max(0, holdPage + Number(pageBtn.dataset.holdPage));
      render();
      return;
    }
    const copyAddr = el.closest<HTMLButtonElement>('[data-copy-addr]');
    if (copyAddr?.dataset.copyAddr) {
      void navigator.clipboard?.writeText(copyAddr.dataset.copyAddr);
      return;
    }
    if (el.closest('[data-hold-swap]')) {
      tab = 'swap';
      rememberDexTab(tab);
      render();
      return;
    }
    const chartBtn = el.closest<HTMLElement>('[data-hold-chart]');
    if (chartBtn?.dataset.holdChart) {
      const key = chartBtn.dataset.holdChart;
      const asset = assetFromKey(key);
      if (asset.issuer) {
        const id = `gt:${ledger}:${asset.currency}.${asset.issuer}_${NATIVE[ledger] === 'XAH' ? 'XAH' : 'XRP'}`;
        document.dispatchEvent(new CustomEvent('opencharts:open-pair', { detail: lookupDexPair(id)?.id ?? id }));
      }
      return;
    }
    const acct = el.closest<HTMLElement>('[data-acct]');
    if (acct?.dataset.acct) {
      acctTab = acct.dataset.acct as AcctTab;
      render();
      return;
    }
    const tb = el.closest<HTMLElement>('[data-dex-tab]');
    if (tb) {
      tab = tb.dataset.dexTab as Tab;
      rememberDexTab(tab);
      preview = null;
      signNote = '';
      render();
      if (tab === 'book' || tab === 'trade' || tab === 'swap') void loadBook();
      if (tab === 'account' || tab === 'swap' || tab === 'trade') void refreshAccount();
      if (tab === 'amm') {
        void loadAmm().then(render);
        void loadAccount().then(render);
      }
      return;
    }
    if (el.closest('[data-flip]')) {
      side = side === 'buy' ? 'sell' : 'buy';
      render();
      return;
    }
    const chip = el.closest<HTMLButtonElement>('[data-chip]');
    if (chip?.dataset.chip) {
      const form = chip.closest<HTMLFormElement>('form');
      const from = form ? swapSelection(form).from : quote;
      const bal = balanceOf(from);
      const input = form?.querySelector<HTMLInputElement>('[name="pay"]');
      if (input && bal != null) {
        input.value = formatAmountInput((bal * Number(chip.dataset.chip)) / 100, 8);
        if (form) paintSwapQuote(form);
      }
      return;
    }
    if (el.closest('[data-swap-flip]')) {
      const form = el.closest<HTMLFormElement>('form');
      const from = form?.querySelector<HTMLSelectElement>('[name="from"]');
      const to = form?.querySelector<HTMLSelectElement>('[name="to"]');
      if (from && to) {
        const tmp = from.value;
        from.value = to.value;
        to.value = tmp;
        if (form) paintSwapQuote(form);
      }
      return;
    }
    const sideBtn = el.closest<HTMLButtonElement>('button[data-side]');
    if (sideBtn?.dataset.side === 'buy' || sideBtn?.dataset.side === 'sell') {
      side = sideBtn.dataset.side;
      preview = null;
      render();
      return;
    }
    const ot = el.closest<HTMLElement>('[data-otype]');
    if (ot) {
      orderType = ot.dataset.otype as 'limit' | 'market';
      preview = null;
      render();
      return;
    }
    const swapOt = el.closest<HTMLElement>('[data-swap-type]');
    if (swapOt?.dataset.swapType === 'market' || swapOt?.dataset.swapType === 'limit') {
      swapOrder = swapOt.dataset.swapType;
      preview = null;
      render();
      return;
    }
    const lvl = el.closest<HTMLElement>('.dex-lvl[data-price]');
    if (lvl?.dataset.price) {
      bookPick = { price: Number(lvl.dataset.price), side: lvl.classList.contains('ask') ? 'buy' : 'sell' };
      orderType = 'limit';
      side = bookPick.side;
      render();
      return;
    }
    if (el.closest('[data-dex-sign]')) {
      void sign();
      return;
    }
    const cancel = el.closest<HTMLElement>('[data-cancel]');
    if (cancel) {
      const addr = requireAccount();
      if (addr) setPreview(buildCancel(ledger, addr, Number(cancel.dataset.cancel)), [t('dex.cancelOrder', { n: cancel.dataset.cancel ?? '' }), t('dex.feeNote')]);
      return;
    }
    const add = el.closest<HTMLElement>('[data-trust-add]');
    if (add) {
      const addr = requireAccount();
      const a = assetFromKey(add.dataset.trustAdd!);
      if (addr) setPreview(buildTrustSet(ledger, addr, a, 1e15), [t('dex.addLine', { code: code(a) }), t('dex.reserveNote'), t('dex.feeNote')]);
      return;
    }
    const rm = el.closest<HTMLElement>('[data-trust-remove]');
    if (rm) {
      const addr = requireAccount();
      const a = assetFromKey(rm.dataset.trustRemove!);
      if (addr) setPreview(buildTrustSet(ledger, addr, a, 0), [t('dex.removeLine', { code: code(a) }), t('dex.feeNote')]);
    }
  });

  root.addEventListener('input', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.closest('[data-dex-form="trade"]')) updateEstimate();
    const swap = target.closest<HTMLFormElement>('[data-dex-form="swap"]');
    if (swap) paintSwapQuote(swap);
  });

  root.addEventListener('change', (ev) => {
    const target = ev.target as HTMLElement;
    const ack = target.closest<HTMLInputElement>('[data-rwa-ack]');
    if (ack) {
      riskAccepted = ack.checked;
      const form = ack.closest<HTMLFormElement>('[data-dex-form="swap"]');
      if (form) paintSwapQuote(form);
      return;
    }
    const swap = target.closest<HTMLFormElement>('[data-dex-form="swap"]');
    if (swap && target.closest('select')) refreshSwapRisk(swap);
  });

  root.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const form = ev.target as HTMLFormElement;
    const kind = form.dataset.dexForm;
    if (kind === 'trade') void previewTrade(form).then(() => { if (preview) void sign(); });
    else if (kind === 'book-limit') previewBookLimit(form);
    else if (kind === 'swap') void previewSwap(form).then(() => { if (preview) void sign(); });
    else if (kind === 'amm-deposit') previewDeposit(form);
    else if (kind === 'amm-withdraw') previewWithdraw(form);
    else if (kind === 'watch') {
      const v = (form.querySelector<HTMLInputElement>('[name="addr"]')?.value ?? '').trim();
      if (v && !CLASSIC_ADDRESS_RE.test(v)) {
        accountErr = t('dex.badAddress');
        account = null;
        render();
        return;
      }
      watchedAddress = v;
      accountErr = '';
      void refreshAccount();
    }
  });

  xamanBtn.addEventListener('click', () => {
    if (xappActive()) return;
    const s = xamanState();
    if (!s.configured) return;
    void (s.account ? disconnectXaman() : connectXaman()).catch((err) => {
      signNote = escapeHtml(err instanceof Error ? err.message : String(err));
      render();
    });
  });

  onXamanChange(() => {
    paintXaman();
    if (visible) void refreshAccount();
  });
  root.addEventListener('change', (ev) => {
    const box = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-hide-zero]');
    if (!box) return;
    hideZero = box.checked;
    holdPage = 0;
    render();
  });
  onPnlReport(() => {
    if (tab === 'account' && acctTab === 'tokens') render();
  });
  document.addEventListener('opencharts:show-pnl', () => {
    tab = 'account';
    rememberDexTab(tab);
    acctTab = 'pnl';
    render();
    void refreshAccount();
  });
  document.addEventListener('opencharts:show-account', (ev) => {
    const which = (ev as CustomEvent<string>).detail;
    tab = 'account';
    rememberDexTab(tab);
    if (which === 'tokens' || which === 'pnl' || which === 'pools' || which === 'nft' || which === 'orders' || which === 'history') acctTab = which;
    render();
    void refreshAccount();
  });
  void initXaman();
  onLangChange(() => {
    if (visible) render();
  });

  return {
    setPair(sourceId: string, pairId: string): void {
      if (sourceId !== 'dex') return;
      const ref = lookupDexPair(pairId);
      if (!ref || (ref.networkId !== 'xrpl' && ref.networkId !== 'xahau')) return;
      if (pair?.id === ref.id) return;
      pair = ref;
      ledger = ref.networkId as LedgerId;
      if (ledger !== 'xrpl' && tab === 'amm') {
        tab = 'account';
        rememberDexTab(tab);
      }
      pairSeq += 1;
      const seq = pairSeq;
      book = null;
      bookErr = '';
      flags = [];
      preview = null;
      signNote = '';
      riskAccepted = false;
      amm = null;
      ammErr = '';
      render();
      void resolveAssets(ref)
        .then((assets) => {
          if (seq !== pairSeq) return;
          base = assets.base;
          quote = assets.quote;
          paintPair();
          if (visible) {
            void loadBook();
            void refreshAccount();
          }
          void afterCandleLoad().then(() => {
            if (seq === pairSeq) void loadIssuerFlags(seq);
          });
        })
        .catch((err) => {
          bookErr = err instanceof Error ? err.message : String(err);
          render();
        });
      paintPair();
    },
    setVisible(on: boolean): void {
      visible = on;
      if (on) {
        startPolling();
        render();
        if (pair) {
          void loadBook();
          void refreshAccount();
        }
      } else if (timer) {
        clearInterval(timer);
        timer = undefined;
      }
    },
  };
}
