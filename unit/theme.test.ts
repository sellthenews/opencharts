// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { isThemeName, loadTheme, themeColorMeta } from '../src/theme.ts';

test('only the Swapwick theme remains', () => {
  assert.equal(isThemeName('swapwick'), true);
  assert.equal(isThemeName('glass'), false);
  assert.equal(isThemeName('light'), false);
  assert.equal(themeColorMeta(), '#0b0f17');
});

test('a saved older theme is replaced', () => {
  const store = new Map<string, string>([['opencharts:theme', 'glass']]);
  const previous = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    },
  });
  try {
    assert.equal(loadTheme(), 'swapwick');
    assert.equal(store.get('opencharts:theme'), 'swapwick');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previous });
  }
});
