// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { priceForY, yForPrice } from '../src/scale-map.ts';

test('a regular scale places the midpoint halfway in price', () => {
  const y = yForPrice(150, 100, 200, 80, 20, false);
  assert.equal(y, 50);
  assert.equal(priceForY(50, 100, 200, 80, 20, false), 150);
});

test('a logarithmic scale places the midpoint at the geometric mean', () => {
  const y = yForPrice(100, 10, 1000, 90, 10, true);
  assert.ok(y !== null && Math.abs(y - 50) < 1e-9);
  const back = priceForY(50, 10, 1000, 90, 10, true);
  assert.ok(back !== null && Math.abs(back - 100) < 1e-9);
  const linear = yForPrice(100, 10, 1000, 90, 10, false);
  assert.ok(linear !== null && Math.abs(linear - 50) > 20);
});

test('a logarithmic scale does not place a non-positive price', () => {
  assert.equal(yForPrice(0, 10, 1000, 90, 10, true), null);
  assert.equal(yForPrice(-5, 10, 1000, 90, 10, true), null);
  assert.equal(priceForY(50, -10, 1000, 90, 10, true), null);
});
