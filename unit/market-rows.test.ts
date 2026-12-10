// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';

import { directoryWindow } from '../src/watchlist-window.ts';

test('the XRPL directory paints the first 30 rows, then the scrolled window', () => {
  assert.deepEqual(directoryWindow(400, 0), { start: 0, end: 30 });
  assert.deepEqual(directoryWindow(12, 0), { start: 0, end: 12 });
  assert.deepEqual(directoryWindow(400, 48 * 10), { start: 6, end: 36 });
  assert.deepEqual(directoryWindow(400, 48 * 390), { start: 370, end: 400 });
});
