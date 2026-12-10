// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { accountScope, scopedStorageKey, setAccountScope } from '../src/dex/account-scope.ts';

const ADDR = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';

test('outside an xApp account, storage keys stay global', () => {
  setAccountScope(null);
  assert.equal(accountScope(), null);
  assert.equal(scopedStorageKey('opencharts:drawings:dex:pair'), 'opencharts:drawings:dex:pair');
  setAccountScope('not-an-address');
  assert.equal(accountScope(), null);
});

test('drawings and templates are stored under the xApp r-address', () => {
  setAccountScope(ADDR);
  assert.equal(accountScope(), ADDR);
  assert.equal(scopedStorageKey('opencharts:drawings:dex:XRP'), `opencharts:${ADDR}:drawings:dex:XRP`);
  assert.equal(scopedStorageKey('opencharts:templates'), `opencharts:${ADDR}:templates`);
  setAccountScope(null);
});
