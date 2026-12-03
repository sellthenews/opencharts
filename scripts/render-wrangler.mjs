// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

// Fills D1 and KV ids into a gitignored wrangler file, then runs wrangler.
// Deploy requires OPENCHARTS_D1_ID and OPENCHARTS_KV_ID. Local dev substitutes
// placeholders when those variables are absent. Ids are not printed.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2] === 'dev' ? 'dev' : 'deploy';
const d1Pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kvPattern = /^[0-9a-f]{32}$/i;

let d1 = (process.env.OPENCHARTS_D1_ID ?? '').trim();
let kv = (process.env.OPENCHARTS_KV_ID ?? '').trim();
if (!d1 || !kv) {
  if (mode !== 'dev') {
    console.error(
      'Set OPENCHARTS_D1_ID and OPENCHARTS_KV_ID before deploy. Copy them from the Cloudflare dashboard (D1 database opencharts-accounts, KV namespace bound as ACCOUNTS). Do not commit them.',
    );
    process.exit(1);
  }
  d1 = d1 || '00000000-0000-0000-0000-000000000000';
  kv = kv || '00000000000000000000000000000000';
  console.error('OPENCHARTS_D1_ID or OPENCHARTS_KV_ID is unset. Local dev is using placeholder ids.');
}
if (!d1Pattern.test(d1) || !kvPattern.test(kv)) {
  console.error('OPENCHARTS_D1_ID or OPENCHARTS_KV_ID does not look like a Cloudflare id. Deploy stopped.');
  process.exit(1);
}

const src = readFileSync(join(root, 'worker/wrangler.toml'), 'utf8');
const rendered = src.replaceAll('$OPENCHARTS_D1_ID', d1).replaceAll('$OPENCHARTS_KV_ID', kv);
const dest = join(root, 'worker/.wrangler-deploy.toml');
writeFileSync(dest, rendered);

const args =
  mode === 'dev'
    ? ['wrangler', 'dev', '--local', '--config', 'worker/.wrangler-deploy.toml']
    : ['wrangler', 'deploy', '--config', 'worker/.wrangler-deploy.toml'];
const result = spawnSync('npx', args, { stdio: 'inherit', cwd: root, shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
