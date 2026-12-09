// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import { LineStyle, createSeriesMarkers } from 'lightweight-charts';
import type { IPriceLine, ISeriesApi, ISeriesMarkersPluginApi, SeriesMarker, SeriesType, Time, UTCTimestamp } from 'lightweight-charts';
import { fetchAccount } from './account';
import { fetchOrderBook, spread } from './book';
import { escapeHtml } from '../html';
import { decodeXrplCurrency } from '../sources/ledger-tokens';
import {
  DEMO_WHALE_WALLET,
  assetKey,
  computeWalletPnl,
  fillsFromTransactions,
  isClassicAddress,
  loadWalletTransactions,
  pairTrades,
  type AssetRef,
  type ChartMark,
  type TokenPrice,
  type TradeFill,
  type WalletPnl,
} from './wallet-pnl';

const ADDR_KEY = 'opencharts:watch-wallet';
const MARKS_KEY = 'opencharts:wallet-marks';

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
  const walletForm = form;
  const walletInput = input;
  const walletPanel = panel;

  let showMarks = localStorage.getItem(MARKS_KEY) !== 'off';
  let fills: TradeFill[] = [];
  let report: WalletPnl | null = null;
  let prices: TokenPrice = { xrpPerToken: {}, rlusdPerXrp: 0 };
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
    if (!report || !kpis || !best || !worst || !table) {
      if (kpis) kpis.innerHTML = '';
      return;
    }
    const kpi = (label: string, value: string, tone = '') =>
      `<div class="wallet-kpi ${tone}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
    kpis.innerHTML = [
      kpi('Total value', `${fmt(report.totalValueXrp)} XRP`),
      kpi('Realized PnL', `${signed(report.realizedXrp)} XRP`, tone(report.realizedXrp)),
      kpi('Unrealized PnL', `${signed(report.unrealizedXrp)} XRP`, tone(report.unrealizedXrp)),
      kpi('Win rate', report.winRate == null ? '—' : `${(report.winRate * 100).toFixed(0)}%`),
    ].join('');
    best.innerHTML = listMoves(report.best);
    worst.innerHTML = listMoves(report.worst);
    table.innerHTML = report.assets.length
      ? report.assets
          .map(
            (row) => `<tr>
              <td data-label="Asset">${escapeHtml(row.currency)}<br><span class="wallet-muted">${escapeHtml(row.issuer ? short(row.issuer) : 'XRP')}</span></td>
              <td data-label="Qty">${fmt(row.qty)}</td>
              <td data-label="Avg entry">${fmt(row.avgEntryXrp)} XRP<br><span class="wallet-muted">${fmt(row.avgEntryRlusd)} RLUSD</span></td>
              <td data-label="Price">${row.priceXrp > 0 ? `${fmt(row.priceXrp)} XRP` : '—'}</td>
              <td data-label="PnL" class="${tone(row.pnlXrp)}">${signed(row.pnlXrp)} XRP${row.pnlPct == null ? '' : `<br><span class="wallet-muted">${signed(row.pnlPct)}%</span>`}</td>
            </tr>`,
          )
          .join('')
      : '<tr><td class="wallet-muted">No priced fills in the loaded history.</td></tr>';
  }

  async function load(address: string): Promise<void> {
    const addr = address.trim();
    walletPanel.hidden = false;
    if (!(await isClassicAddress(addr))) {
      report = null;
      fills = [];
      render('Enter a classic r-address with a valid checksum.');
      syncChart();
      return;
    }
    walletInput.value = addr;
    try {
      localStorage.setItem(ADDR_KEY, addr);
    } catch {
      /* ignore */
    }
    const ticket = ++seq;
    render('Loading account history…');
    try {
      const [history, account] = await Promise.all([loadWalletTransactions(addr), fetchAccount('xrpl', addr)]);
      if (ticket !== seq) return;
      fills = fillsFromTransactions(history.txs, addr);
      const keys = new Map<string, AssetRef>();
      for (const fill of fills) keys.set(assetKey(fill.asset), fill.asset);
      const next: TokenPrice = { xrpPerToken: {}, rlusdPerXrp: 0 };
      const rlusd = await xrpPer('RLUSD', 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De');
      if (rlusd && rlusd > 0) {
        next.xrpPerToken['RLUSD.rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De'] = rlusd;
        next.rlusdPerXrp = 1 / rlusd;
      }
      let priced = 0;
      for (const asset of keys.values()) {
        if (priced >= 8) break;
        if (asset.currency === 'RLUSD' && asset.issuer === 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De') continue;
        const px = await xrpPer(asset.currency, asset.issuer);
        if (px && px > 0) next.xrpPerToken[assetKey(asset)] = px;
        priced += 1;
      }
      if (ticket !== seq) return;
      prices = next;
      const holdings = account.lines.map((line) => ({
        currency: decodeXrplCurrency(line.currency),
        issuer: line.issuer ?? '',
        qty: line.value,
      }));
      report = computeWalletPnl(fills, prices, { xrpBalance: account.native, holdings });
      const cap = history.capped ? ` Oldest fills are outside the ${2000}-transaction cap.` : '';
      render(`${fills.length} fills from ${history.txs.length} transactions${history.cached ? ' (cached)' : ''}.${cap} Read-only.`);
      syncChart();
      opts.onLayout?.();
    } catch (err) {
      if (ticket !== seq) return;
      report = null;
      fills = [];
      render(err instanceof Error ? err.message : String(err));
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
  toggle.addEventListener('click', () => {
    const open = body.hidden;
    body.hidden = !open;
    walletPanel.classList.toggle('is-collapsed', !open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    opts.onLayout?.();
  });
  paintMarksButton();
  let saved = '';
  try {
    saved = localStorage.getItem(ADDR_KEY) ?? '';
  } catch {
    saved = '';
  }
  if (saved) {
    walletInput.value = saved;
    void load(saved);
  }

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

async function xrpPer(currency: string, issuer: string): Promise<number | null> {
  try {
    const book = await fetchOrderBook('xrpl', { currency, issuer }, { currency: 'XRP' }, 20);
    const mid = spread(book);
    const price = mid.bid != null && mid.ask != null ? (mid.bid + mid.ask) / 2 : mid.bid ?? mid.ask;
    return price != null && price > 0 ? price : null;
  } catch {
    return null;
  }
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

function listMoves(moves: WalletPnl['best']): string {
  if (!moves.length) return '<li class="wallet-muted">None</li>';
  return moves
    .map((move) => `<li class="${tone(move.pnlXrp)}">${escapeHtml(move.label)} <strong>${escapeHtml(signed(move.pnlXrp))} XRP</strong></li>`)
    .join('');
}
