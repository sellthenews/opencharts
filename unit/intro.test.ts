// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { LANGS } from '../src/i18n.ts';
import { LANDING } from '../src/i18n-landing.ts';
import { introShouldShow, type IntroGate } from '../src/intro.ts';

const closed: IntroGate = { search: '', hash: '', entered: false, standalone: false, automated: false };

test('intro gate: first visit shows, returning users and deep links open the chart', () => {
  assert.equal(introShouldShow(closed), true);
  assert.equal(introShouldShow({ ...closed, entered: true }), false);
  assert.equal(introShouldShow({ ...closed, automated: true }), false);
  assert.equal(introShouldShow({ ...closed, standalone: true }), false);
  assert.equal(introShouldShow({ ...closed, search: '?dex=xrpl' }), false);
  assert.equal(introShouldShow({ ...closed, search: '?app=1' }), false);
  assert.equal(introShouldShow({ ...closed, hash: '#app' }), false);
  assert.equal(introShouldShow({ ...closed, hash: '#account=ok' }), false);
  assert.equal(introShouldShow({ ...closed, entered: true, hash: '#home' }), true);
  assert.equal(introShouldShow({ ...closed, automated: true, search: '?home=1' }), true);
  assert.equal(introShouldShow({ ...closed, hash: '#intro' }), true);
});

test('every language has the intro copy, and Polish is not a copy of English', () => {
  const keys = Object.keys(LANDING.en);
  assert.ok(keys.length >= 16);
  for (const lang of LANGS) {
    const table = LANDING[lang.id];
    assert.ok(table, lang.id);
    for (const key of keys) {
      assert.equal(typeof table[key], 'string', `${lang.id} ${key}`);
      assert.ok(table[key].trim().length > 0, `${lang.id} ${key}`);
    }
  }
  assert.notEqual(LANDING.pl['land.heroTitle'], LANDING.en['land.heroTitle']);
  assert.notEqual(LANDING.pl['land.support'], LANDING.en['land.support']);
});
