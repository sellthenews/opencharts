// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pairsFromXrplRows, xrplListedIcon, type XrplTokenRow } from '../src/dex/xrpl-tokens';

test('XRPL rows become XRP pairs sorted as given, with names and icons', () => {
  const rows: XrplTokenRow[] = [
    { currency: '524C555344000000000000000000000000000000', issuer: 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De', code: 'RLUSD', name: 'Ripple USD', icon: 'https://s2.xrplmeta.org/icon/rlusd.png', volume: 90 },
    { currency: '50484E4958000000000000000000000000000000', issuer: 'rDFXbW2ZZCG5WgPtqwNiA2xZokLMm9ivmN', code: 'PHNIX', name: 'Phoenix', icon: null, volume: 10 },
  ];
  const pairs = pairsFromXrplRows(rows);
  assert.equal(pairs[0]?.base, 'RLUSD');
  assert.equal(pairs[0]?.quote, 'XRP');
  assert.equal(pairs[0]?.baseIssuer, 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De');
  assert.equal(pairs[0]?.name, 'Ripple USD');
  assert.equal(pairs[1]?.baseIssuer, 'rDFXbW2ZZCG5WgPtqwNiA2xZokLMm9ivmN');
  assert.match(pairs[1]?.id ?? '', /rDFXbW2ZZCG5WgPtqwNiA2xZokLMm9ivmN/);
  assert.equal(xrplListedIcon('RLUSD', 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De'), 'https://s2.xrplmeta.org/icon/rlusd.png');
});
