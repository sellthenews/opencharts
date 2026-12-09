// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { flexCaption, xIntentUrl } from '../src/dex/share-card.ts';

test('the flex caption names the side, the token, and the total', () => {
  const text = flexCaption({ kind: 'best', token: 'RLUSD', tokenPnlXrp: 12.5, tradePnlXrp: 3, totalPnlXrp: 20 });
  assert.match(text, /^Best on Swapwick: RLUSD \+12\.50 XRP/);
  assert.match(text, /Total PnL \+20\.00 XRP$/);
  const worst = flexCaption({ kind: 'worst', token: null, tokenPnlXrp: null, tradePnlXrp: null, totalPnlXrp: -1 });
  assert.match(worst, /^Worst on Swapwick: no token yet/);
});

test('the X intent carries the caption and the site', () => {
  const url = new URL(xIntentUrl('Best on Swapwick'));
  assert.equal(url.origin + url.pathname, 'https://twitter.com/intent/tweet');
  assert.equal(url.searchParams.get('text'), 'Best on Swapwick');
  assert.equal(url.searchParams.get('url'), 'https://swapwick.com/');
});
