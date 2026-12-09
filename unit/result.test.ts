// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { engineReason } from '../src/dex/result.ts';

test('ledger results use plain language', () => {
  assert.match(engineReason('tesSUCCESS'), /succeeded/);
  assert.match(engineReason('tecPATH_PARTIAL'), /part of the amount/);
  assert.match(engineReason('tecUNFUNDED_OFFER'), /not funded/);
  assert.match(engineReason('tecNO_LINE'), /trust line/);
  assert.match(engineReason('tecINSUF_RESERVE'), /reserve/);
  assert.match(engineReason('tefPAST_SEQ'), /expired/);
  assert.match(engineReason('tecUNKNOWN'), /tecUNKNOWN/);
  assert.match(engineReason(null), /not in a validated ledger/);
});
