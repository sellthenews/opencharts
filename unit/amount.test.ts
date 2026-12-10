// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAmountInput, parseAmount } from '../src/dex/amount.ts';

test('editable amounts are plain numbers without thousands separators', () => {
  assert.equal(formatAmountInput(154626.42), '154626.42');
  assert.equal(formatAmountInput(154626.42).includes(','), false);
  assert.equal(formatAmountInput(0.0000064672), '0.0000064672');
  assert.equal(formatAmountInput(1), '1');
  assert.equal(formatAmountInput(12.5), '12.5');
});

test('grouped amounts parse to the number the user meant', () => {
  assert.equal(parseAmount('154.626.42'), 154626.42);
  assert.equal(parseAmount('154,626.42'), 154626.42);
  assert.equal(parseAmount('154.626,42'), 154626.42);
  assert.equal(parseAmount('1 234.56'), 1234.56);
  assert.equal(parseAmount('1\u00a0234,56'), 1234.56);
  assert.equal(parseAmount('1.234.567'), 1234567);
  assert.equal(parseAmount('1,234,567'), 1234567);
  assert.equal(parseAmount('0.0000064672'), 0.0000064672);
  assert.equal(parseAmount('12,5'), 12.5);
  assert.equal(parseAmount('12.5'), 12.5);
  assert.equal(parseAmount('1.234'), 1.234);
  assert.equal(parseAmount(''), NaN);
  assert.equal(parseAmount('abc'), NaN);
  assert.notEqual(parseAmount('154.626.42'), 0);
});
