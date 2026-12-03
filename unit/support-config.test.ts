// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SUPPORT_CONFIG,
  formatSupportUsd,
  supportAddress,
  supportLink,
  supportProgress,
  supportTag,
  xamanPayUrl,
} from '../src/config/support.ts';

test('the published figures are the configured defaults, not a guessed total', () => {
  assert.equal(SUPPORT_CONFIG.month, '2026-12');
  assert.equal(SUPPORT_CONFIG.goalUsd, 20);
  assert.equal(SUPPORT_CONFIG.raisedUsd, 0);
  assert.equal(SUPPORT_CONFIG.destinationTag, null);
  assert.equal(SUPPORT_CONFIG.kofiUrl, '');
  assert.equal(SUPPORT_CONFIG.githubSponsorsUrl, '');
  const bar = supportProgress(SUPPORT_CONFIG);
  assert.equal(bar.percent, 0);
  assert.equal(bar.text, 'Keep Swapwick free — monthly costs: $20 · raised: $0 (0%)');
});

test('progress caps the bar at 100 percent and keeps the real ratio in the text', () => {
  const over = supportProgress({ ...SUPPORT_CONFIG, goalUsd: 20, raisedUsd: 50 });
  assert.equal(over.percent, 100);
  assert.equal(over.text, 'Keep Swapwick free — monthly costs: $20 · raised: $50 (250%)');
  const half = supportProgress({ ...SUPPORT_CONFIG, goalUsd: 20, raisedUsd: 5 });
  assert.equal(half.percent, 25);
  assert.equal(formatSupportUsd(12.5), '$12.50');
});

test('a missing address hides Xaman, and a tag is added only when it is set', () => {
  assert.equal(supportAddress({ ...SUPPORT_CONFIG, xrpAddress: '' }), '');
  assert.equal(supportAddress({ ...SUPPORT_CONFIG, xrpAddress: 'not-an-address' }), '');
  assert.equal(supportTag({ ...SUPPORT_CONFIG, destinationTag: 1.5 }), null);
  assert.equal(supportTag({ ...SUPPORT_CONFIG, destinationTag: 42 }), 42);
  assert.equal(supportLink('http://ko-fi.com/swapwick'), '');
  assert.equal(supportLink(''), '');
  const address = SUPPORT_CONFIG.xrpAddress;
  assert.equal(xamanPayUrl(address, 'xrp', null), `https://xaman.app/detect/request:${address}`);
  assert.equal(
    xamanPayUrl(address, 'rlusd', null, {
      currency: '524C555344000000000000000000000000000000',
      issuer: 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De',
    }),
    `https://xaman.app/detect/request:${address}?currency=524C555344000000000000000000000000000000&issuer=rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De`,
  );
  assert.equal(xamanPayUrl(address, 'xrp', 7), `https://xaman.app/detect/request:${address}?dt=7`);
  assert.equal(xamanPayUrl(address, 'xrp', null, undefined, 5), `https://xaman.app/detect/request:${address}?amount=5`);
  assert.equal(
    xamanPayUrl(address, 'rlusd', null, {
      currency: '524C555344000000000000000000000000000000',
      issuer: 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De',
    }, 10),
    `https://xaman.app/detect/request:${address}?currency=524C555344000000000000000000000000000000&issuer=rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De&amount=10`,
  );
});
