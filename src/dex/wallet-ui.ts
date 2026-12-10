// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { LineStyle, createSeriesMarkers } from 'lightweight-charts';
import type { IPriceLine, ISeriesApi, ISeriesMarkersPluginApi, SeriesMarker, SeriesType, Time, UTCTimestamp } from 'lightweight-charts';
import { escapeHtml } from '../html';
import { t } from '../i18n';
import { decodeXrplCurrency } from '../sources/ledger-tokens';
import { drawFlexCard, flexCaption, xIntentUrl, type FlexCard } from './share-card';
import { openXappBrowser } from './xaman';
import { clearWatchedAddresses } from './account-scope';
import {
  DEMO_WHALE_WALLET,
  fillsFromTransactions,
  isClassicAddress,
  loadWalletTransactions,
  pairTrades,
  subscribe,
  type AssetRef,
  type ChartMark,
  type PnlReport,
  type PnlTokenRow,
  type TradeFill,
} from './wallet-pnl';

const MARKS_KEY = 'opencharts:wallet-marks';

let latestReport: PnlReport | null = null;
const pnlWatchers = new Set<(report: PnlReport | null) => void>();

export function latestPnlReport(): PnlReport | null {
  return latestReport;
}

export function onPnlReport(fn: (report: PnlReport | null) => void): () => void {
  pnlWatchers.add(fn);
  return () => pnlWatchers.delete(fn);
}

function publishPnl(report: PnlReport | null): void {
  latestReport = report;
  for (const fn of pnlWatchers) fn(report);
}

export interface WatchPair {
  label: string;
  base: AssetRef;
  quote: AssetRef;
}

export function initWatchWallet(opts: {
  getSeries: () => ISeriesApi<SeriesType>;
  getCandles: () => Array<{ time: number }>;
  getIntervalSec: () => number;
  getPair: () => WatchPair | null;
  onLayout?: () => void;
}): void {
  const form = document.querySelector<HTMLFormElement>('#watch-wallet');
  const input = document.querySelector<HTMLInputElement>('#watch-wallet-addr');
  const demo = document.querySelector<HTMLButtonElement>('#watch-wallet-demo');
  const marksBtn = document.querySelector<HTMLButtonElement>('#watch-wallet-marks');
  const panel = document.querySelector<HTMLElement>('#wallet-pnl');
  const toggle = document.querySelector<HTMLButtonElement>('#wallet-pnl-toggle');
  const body = document.querySelector<HTMLElement>('#wallet-pnl-body');
  if (!form || !input || !panel || !toggle || !body) return;
  const pnlBody = body;
  const pnlToggle = toggle;
  clearWatchedAddresses();
  const walletForm = form;
  const walletInput = input;
  const walletPanel = panel;
  walletInput.value = '';

  let showMarks = localStorage.getItem(MARKS_KEY) !== 'off';
  let fills: TradeFill[] = [];
  let engine: PnlReport | null = null;
  let subscription: { unsubscribe(): void } | null = null;
  let markers: ISeriesMarkersPluginApi<Time> | null = null;
  let markerSeries: ISeriesApi<SeriesType> | null = null;
  let priceLine: IPriceLine | null = null;
  let lineSeries: ISeriesApi<SeriesType> | null = null;
  let seq = 0;

  function paintMarksButton(): void {
    if (!marksBtn) return;
    marksBtn.setAttribute('aria-pressed', showMarks ? 'true' : 'false');
    marksBtn.classList.toggle('is-on', showMarks);
  }

  function snap(time: number): number | null {
    const candles = opts.getCandles();
    if (!candles.length) return null;
    let best: number | null = null;
    for (const candle of candles) {
      if (candle.time <= time && (best == null || candle.time > best)) best = candle.time;
    }
    const interval = opts.getIntervalSec();
    if (best == null) return candles[0]!.time <= time + interval ? candles[0]!.time : null;
    if (time - best > interval * 2 && best !== candles[candles.length - 1]!.time) return null;
    return best;
  }

  function syncChart(): void {
    let series: ISeriesApi<SeriesType>;
    try {
      series = opts.getSeries();
    } catch {
      return;
    }
    if (markerSeries !== series) {
      markers = createSeriesMarkers(series, []);
      markerSeries = series;
      priceLine = null;
      lineSeries = series;
    }
    const clearLine = () => {
      if (priceLine && lineSeries) {
        try {
          lineSeries.removePriceLine(priceLine);
        } catch {
          /* series already replaced */
        }
      }
      priceLine = null;
    };
    const pair = opts.getPair();
    if (!showMarks || !pair || !fills.length) {
      markers?.setMarkers([]);
      clearLine();
      return;
    }
    const { marks, avgEntry } = pairTrades(fills, pair.base, pair.quote);
    const drawn: SeriesMarker<Time>[] = [];
    for (const mark of marks) {
      const time = snap(mark.time);
      if (time == null) continue;
      drawn.push(markerOf(mark, time));
    }
    markers?.setMarkers(drawn);
    clearLine();
    if (avgEntry != null && avgEntry > 0) {
      try {
        priceLine = series.createPriceLine({
          price: avgEntry,
          color: '#5b9cf6',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'Avg Entry',
        });
        lineSeries = series;
      } catch {
        priceLine = null;
      }
    }
  }

  function render(note: string): void {
    const kpis = document.querySelector('#wallet-kpis');
    const best = document.querySelector('#wallet-best');
    const worst = document.querySelector('#wallet-worst');
    const table = document.querySelector('#wallet-assets');
    const status = document.querySelector('#wallet-pnl-note');
    if (status) status.textContent = note;
    if (!engine || !kpis || !best || !worst || !table) {
      if (kpis) kpis.innerHTML = '';
      if (best) best.innerHTML = '';
      if (worst) worst.innerHTML = '';
      if (table) table.innerHTML = '';
      return;
    }
    const report = engine;
    const kpi = (label: string, value: string, toneName = '') =>
      `<div class="wallet-kpi ${toneName}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
    const usd = report.totalPnlUsd == null ? '—' : `${signed(report.totalPnlUsd)} USD${report.usdEstimated ? ' est.' : ''}`;
    kpis.innerHTML = [
      kpi('Total PnL', `${signed(report.totalPnlXrp)} XRP`, tone(report.totalPnlXrp)),
      kpi('Total PnL USD', usd, tone(report.totalPnlUsd ?? 0)),
      kpi('Realized', `${signed(report.realizedXrp)} XRP`, tone(report.realizedXrp)),
      kpi('Unrealized', `${signed(report.unrealizedXrp)} XRP`, tone(report.unrealizedXrp)),
      kpi('Losses', `${fmt(report.totalLossesXrp)} XRP`, report.totalLossesXrp > 0 ? 'is-down' : ''),
      kpi('Win rate', report.winRate == null ? '—' : `${(report.winRate * 100).toFixed(0)}%`),
    ].join('');
    best.innerHTML = rankLines(report.bestToken, report.bestTrade);
    worst.innerHTML = rankLines(report.worstToken, report.worstTrade);
    table.innerHTML = report.tokens.length
      ? report.tokens.map((row) => tokenRow(row)).join('')
      : '<tr><td class="wallet-muted">No tokens in the loaded history yet.</td></tr>';
  }

  function showPanel(): void {
    walletPanel.hidden = false;
    walletPanel.classList.remove('is-collapsed');
    pnlBody.hidden = false;
    pnlToggle.setAttribute('aria-expanded', 'true');
  }

  function renderError(message: string, address: string): void {
    showPanel();
    const status = document.querySelector('#wallet-pnl-note');
    if (!status) return;
    status.replaceChildren(document.createTextNode(`${message} `));
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'wallet-retry';
    retry.textContent = t('wallet.retry');
    retry.addEventListener('click', () => void load(address));
    status.append(retry);
  }

  async function load(address: string): Promise<void> {
    const addr = address.trim();
    showPanel();
    if (!(await isClassicAddress(addr))) {
      subscription?.unsubscribe();
      subscription = null;
      engine = null;
      fills = [];
      render('Enter a classic r-address with a valid checksum.');
      syncChart();
      return;
    }
    walletInput.value = addr;
    const ticket = ++seq;
    subscription?.unsubscribe();
    engine = null;
    const bar = document.querySelector<HTMLElement>('#wallet-pnl-bar');
    if (bar) bar.style.width = '8%';
    render('Loading the first page of history…');
    subscription = subscribe(
      addr,
      (progress) => {
        if (ticket !== seq) return;
        const width = progress.historyComplete ? '100%' : `${Math.min(92, 12 + progress.pages * 10)}%`;
        if (bar) bar.style.width = width;
        if (!engine) render(`Reading ${progress.phase}… ${progress.transactions} transactions`);
      },
      (next) => {
        if (ticket !== seq) return;
        engine = next;
        publishPnl(next);
        const tail = next.partial ? ' Older history is still loading.' : '';
        const est = next.usdEstimated ? ' Some USD figures are estimated from the on-ledger XRP/RLUSD rate.' : '';
        render(`${next.transactions} transactions.${tail}${est} Read-only.`);
        opts.onLayout?.();
      },
      {
        mode: 'inline',
        onError(err) {
          if (ticket !== seq) return;
          engine = null;
          renderError(err.message, addr);
        },
      },
    );
    void loadMarks(addr, ticket);
  }

  async function loadMarks(addr: string, ticket: number): Promise<void> {
    try {
      const history = await loadWalletTransactions(addr);
      if (ticket !== seq) return;
      fills = fillsFromTransactions(history.txs, addr);
      syncChart();
    } catch {
      if (ticket !== seq) return;
      fills = [];
      syncChart();
    }
  }

  walletForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void load(walletInput.value);
  });
  demo?.addEventListener('click', () => {
    walletInput.value = DEMO_WHALE_WALLET;
    void load(DEMO_WHALE_WALLET);
  });
  marksBtn?.addEventListener('click', () => {
    showMarks = !showMarks;
    try {
      localStorage.setItem(MARKS_KEY, showMarks ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    paintMarksButton();
    syncChart();
  });
  walletPanel.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-share]');
    if (!btn || !engine) return;
    const kind = btn.dataset.share === 'worst' ? 'worst' : 'best';
    const token = kind === 'best' ? engine.bestToken : engine.worstToken;
    const trade = kind === 'best' ? engine.bestTrade : engine.worstTrade;
    const code = token && /^[0-9A-Fa-f]{40}$/.test(token.currency) ? decodeXrplCurrency(token.currency) : token?.currency ?? null;
    const card: FlexCard = {
      kind,
      token: code,
      tokenPnlXrp: token?.pnlXrp ?? null,
      tradePnlXrp: trade?.pnlXrp ?? null,
      totalPnlXrp: engine.totalPnlXrp,
    };
    const caption = flexCaption(card);
    const canvas = document.createElement('canvas');
    const logo = new Image();
    logo.onload = () => finishShare(canvas, card, logo);
    logo.onerror = () => finishShare(canvas, card, null);
    logo.src = './icons/logo-32.png';
    void openXappBrowser(xIntentUrl(caption));
  });
  toggle.addEventListener('click', () => {
    const open = body.hidden;
    body.hidden = !open;
    walletPanel.classList.toggle('is-collapsed', !open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    opts.onLayout?.();
  });
  paintMarksButton();
  syncWalletChart = syncChart;
}

let syncWalletChart = (): void => {};

export function syncWalletChartNow(): void {
  syncWalletChart();
}

function markerOf(mark: ChartMark, time: number): SeriesMarker<Time> {
  const buy = mark.side === 'buy';
  return {
    time: time as UTCTimestamp,
    position: buy ? 'belowBar' : 'aboveBar',
    shape: buy ? 'arrowUp' : 'arrowDown',
    color: buy ? '#26a69a' : '#ef5350',
    text: buy ? 'B' : 'S',
  };
}

function finishShare(canvas: HTMLCanvasElement, card: FlexCard, logo: CanvasImageSource | null): void {
  drawFlexCard(canvas, card, logo);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `swapwick-${card.kind}.png`;
    link.click();
    URL.revokeObjectURL(link.href);
  });
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 6;
  return n.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function signed(n: number): string {
  const text = fmt(n);
  return n > 0 ? `+${text}` : text;
}

function tone(n: number): string {
  if (n > 1e-12) return 'is-up';
  if (n < -1e-12) return 'is-down';
  return '';
}

function short(addr: string): string {
  return addr.length > 12 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr;
}

function tokenName(row: PnlTokenRow): string {
  const code = /^[0-9A-Fa-f]{40}$/.test(row.currency) ? decodeXrplCurrency(row.currency) : row.currency;
  const flag = row.flags.includes('airdrop/transfer') ? ' · airdrop/transfer' : '';
  return `${code}${flag}`;
}

function tokenRow(row: PnlTokenRow): string {
  const pnl = row.realizedXrp + row.unrealizedXrp;
  const roi = row.roiPct == null ? '—' : `${signed(row.roiPct)}%`;
  return `<tr>
    <td>${escapeHtml(tokenName(row))}<br><span class="wallet-muted">${escapeHtml(short(row.issuer))}</span></td>
    <td>${fmt(row.bought)}</td>
    <td>${fmt(row.sold)}</td>
    <td>${row.avgBuy == null ? '—' : `${fmt(row.avgBuy)} XRP`}</td>
    <td>${row.avgSell == null ? '—' : `${fmt(row.avgSell)} XRP`}</td>
    <td>${fmt(row.remaining)}</td>
    <td class="${tone(row.realizedXrp)}">${signed(row.realizedXrp)}</td>
    <td class="${tone(row.unrealizedXrp)}">${signed(row.unrealizedXrp)}</td>
    <td class="${tone(pnl)}">${escapeHtml(roi)}</td>
  </tr>`;
}

function rankLines(token: PnlReport['bestToken'], trade: PnlReport['bestTrade']): string {
  const bits: string[] = [];
  if (token) bits.push(`<li class="${tone(token.pnlXrp)}">${escapeHtml(token.currency)} <strong>${escapeHtml(signed(token.pnlXrp))} XRP</strong></li>`);
  if (trade) bits.push(`<li class="${tone(trade.pnlXrp)}">Trade ${escapeHtml(signed(trade.pnlXrp))} XRP</li>`);
  return bits.length ? bits.join('') : '<li class="wallet-muted">None yet</li>';
}
