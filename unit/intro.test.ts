// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { LANGS } from '../src/i18n.ts';
import { introShouldShow, type IntroGate } from '../src/intro.ts';
import { landing as enLanding } from '../src/i18n/packs/en.ts';
import { landing as plLanding } from '../src/i18n/packs/pl.ts';

const closed: IntroGate = { search: '', hash: '', entered: false, standalone: false, automated: false };

test('the chart opens immediately and the landing page stays closed', () => {
  assert.equal(introShouldShow(closed), false);
  assert.equal(introShouldShow({ ...closed, entered: true }), false);
  assert.equal(introShouldShow({ ...closed, hash: '#home' }), false);
  assert.equal(introShouldShow({ ...closed, hash: '#intro' }), false);
  assert.equal(introShouldShow({ ...closed, search: '?home=1' }), false);
});

test('every language has the intro copy, and Polish is not a copy of English', async () => {
  const keys = Object.keys(enLanding);
  assert.ok(keys.length >= 16);
  for (const lang of LANGS) {
    const pack = lang.id === 'en' ? { landing: enLanding } : lang.id === 'pl' ? { landing: plLanding } : await import(`../src/i18n/packs/${lang.id}.ts`);
    const table = pack.landing as Record<string, string>;
    assert.ok(table, lang.id);
    for (const key of keys) {
      assert.equal(typeof table[key], 'string', `${lang.id} ${key}`);
      assert.ok(table[key].trim().length > 0, `${lang.id} ${key}`);
    }
  }
  assert.notEqual(plLanding['land.heroTitle'], enLanding['land.heroTitle']);
  assert.notEqual(plLanding['land.askTitle'], enLanding['land.askTitle']);
});
