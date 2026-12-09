// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const TITLE = 'Swapwick — XRPL & Xahau DEX Terminal';
const DESCRIPTION = 'Trade XRPL, Xahau and verified RWA tokens with Xaman. Live on-chain charts and wallet PnL: profit and loss per token. Open source.';

test('the home page names the DEX terminal and points at the logo card', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, new RegExp(`<title>${TITLE.replace('&', '&amp;')}</title>`));
  assert.match(html, new RegExp(`<meta name="description" content="${DESCRIPTION}"`));
  assert.match(html, /<link rel="canonical" href="https:\/\/swapwick\.com\/"/);
  for (const name of ['og:title', 'og:description', 'twitter:title', 'twitter:description']) {
    assert.match(html, new RegExp(name === 'og:title' || name === 'twitter:title' ? TITLE.replace('&', '&amp;') : DESCRIPTION));
    assert.match(html, new RegExp(`property="${name}"|name="${name}"`));
  }
  assert.match(html, /property="og:image" content="https:\/\/swapwick\.com\/og\.png"/);
  assert.match(html, /name="twitter:image" content="https:\/\/swapwick\.com\/og\.png"/);
  assert.match(html, /href="\.\/favicon\.svg"/);
  assert.match(html, /href="\.\/icons\/icon-192\.png"/);
  assert.match(html, /href="\.\/icons\/apple-touch-icon\.png"/);
  assert.doesNotMatch(html, /not live yet/);
  assert.doesNotMatch(html, /candlestick chart/);
});

test('the manifest, robots, and sitemap match the public site', () => {
  const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8')) as { name: string; description: string };
  assert.equal(manifest.name, TITLE);
  assert.equal(manifest.description, DESCRIPTION);
  const robots = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
  assert.match(robots, /Sitemap: https:\/\/swapwick\.com\/sitemap\.xml/);
  const sitemap = readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/swapwick\.com\/<\/loc>/);
});
