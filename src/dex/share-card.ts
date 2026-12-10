// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

export interface FlexCard {
  kind: 'best' | 'worst';
  token: string | null;
  tokenPnlXrp: number | null;
  tradePnlXrp: number | null;
  totalPnlXrp: number;
}

function signed(n: number): string {
  const body = n.toFixed(2);
  return n > 0 ? `+${body}` : body;
}

/** One line for the X post. The PNG carries the same numbers. */
export function flexCaption(card: FlexCard): string {
  const title = card.kind === 'best' ? 'Best' : 'Worst';
  const token = card.token && card.tokenPnlXrp != null ? `${card.token} ${signed(card.tokenPnlXrp)} XRP` : 'no token yet';
  return `${title} on Swapwick: ${token}. Total PnL ${signed(card.totalPnlXrp)} XRP`;
}

export function xIntentUrl(text: string): string {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent('https://swapwick.com/')}`;
}

export function drawFlexCard(canvas: HTMLCanvasElement, card: FlexCard, logo: CanvasImageSource | null): void {
  const w = 1200;
  const h = 630;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#0b0f17';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, w - 48, h - 48);
  if (logo) ctx.drawImage(logo, 72, 64, 64, 64);
  ctx.fillStyle = '#e8eefc';
  ctx.font = '600 36px sans-serif';
  ctx.fillText('Swapwick', logo ? 156 : 72, 108);
  ctx.fillStyle = '#8ea0c4';
  ctx.font = '24px sans-serif';
  ctx.fillText('XRPL · Xahau · RWA', 72, 168);
  const title = card.kind === 'best' ? 'Best' : 'Worst';
  const pnl = card.tokenPnlXrp ?? card.tradePnlXrp ?? 0;
  ctx.fillStyle = pnl > 0 ? '#26d0b4' : pnl < 0 ? '#ef5350' : '#e8eefc';
  ctx.font = '700 64px sans-serif';
  ctx.fillText(title, 72, 300);
  ctx.font = '600 42px sans-serif';
  const tokenLine = card.token && card.tokenPnlXrp != null ? `${card.token}  ${signed(card.tokenPnlXrp)} XRP` : 'No token yet';
  ctx.fillText(tokenLine, 72, 380);
  ctx.fillStyle = '#e8eefc';
  ctx.font = '32px sans-serif';
  const trade = card.tradePnlXrp == null ? 'Trade —' : `Trade  ${signed(card.tradePnlXrp)} XRP`;
  ctx.fillText(trade, 72, 450);
  ctx.fillStyle = '#8ea0c4';
  ctx.font = '28px sans-serif';
  ctx.fillText(`Total PnL  ${signed(card.totalPnlXrp)} XRP`, 72, 520);
  ctx.fillText('swapwick.com', 72, 570);
}
