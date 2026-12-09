// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import { SUPPORT_CONFIG } from '../src/config/support.ts';
import { handlePnlWorkerMessage, installPnlWorker } from '../src/dex/pnl-worker.ts';
import { memoryTxCache } from '../src/dex/tx-cache.ts';
import type { XrplRpc } from '../src/dex/xrpl-nodes.ts';

const ADDR = SUPPORT_CONFIG.xrpAddress;

test('the worker posts progress, a result, and done', async () => {
  const messages: Array<{ type?: string; report?: { historyComplete?: boolean; transactions?: number } }> = [];
  const rpc: XrplRpc = {
    async request() {
      return { transactions: [] };
    },
    close() {},
  };
  await handlePnlWorkerMessage(
    { type: 'start', jobId: 'job', address: ADDR, discover: false },
    { post: (message) => messages.push(message as { type?: string }), rpc, cache: memoryTxCache() },
  );
  assert.ok(messages.some((message) => message.type === 'result' && message.report?.historyComplete === true));
  assert.equal(messages.at(-1)?.type, 'done');
  assert.equal(messages.some((message) => message.type === 'error'), false);
});

test('a bad address is an error message, not a throw', async () => {
  const messages: Array<{ type?: string; message?: string }> = [];
  await handlePnlWorkerMessage(
    { type: 'start', jobId: 'job', address: 'nope', discover: false },
    { post: (message) => messages.push(message as { type?: string; message?: string }), cache: memoryTxCache(), rpc: { async request() { return {}; }, close() {} } },
  );
  assert.equal(messages.at(-1)?.type, 'error');
  assert.match(messages.at(-1)?.message ?? '', /classic r-address/);
});

test('cancel aborts the walk', async () => {
  const messages: Array<{ type?: string }> = [];
  let calls = 0;
  const jobs = new Map<string, AbortController>();
  const rpc: XrplRpc = {
    async request(_command, _params, opts) {
      calls += 1;
      if (calls === 1) {
        return { transactions: [{ hash: 'a', ledger_index: 3, tx: { TransactionType: 'TrustSet', Account: ADDR, Fee: '10', date: 1 }, meta: { TransactionResult: 'tesSUCCESS', AffectedNodes: [] } }], marker: { seq: 1 } };
      }
      return await new Promise((_resolve, reject) => {
        const fail = () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        };
        if (opts?.signal?.aborted) fail();
        else opts?.signal?.addEventListener('abort', fail, { once: true });
      });
    },
    close() {},
  };
  const running = handlePnlWorkerMessage(
    { type: 'start', jobId: 'job', address: ADDR, discover: false },
    { post: (message) => messages.push(message as { type?: string }), rpc, cache: memoryTxCache(), jobs },
  );
  for (let i = 0; i < 50 && !messages.some((message) => message.type === 'result'); i++) await new Promise((resolve) => setTimeout(resolve, 0));
  await handlePnlWorkerMessage({ type: 'cancel', jobId: 'job' }, { post: () => {}, jobs });
  await running;
  assert.equal(messages.some((message) => message.type === 'error'), false);
  assert.equal(messages.at(-1)?.type, 'done');
});

test('installPnlWorker wires onmessage', () => {
  let posted = 0;
  const scope: { onmessage: ((ev: { data: unknown }) => void) | null; postMessage: (data: unknown) => void } = {
    onmessage: null,
    postMessage: () => {
      posted += 1;
    },
  };
  installPnlWorker(scope);
  assert.equal(typeof scope.onmessage, 'function');
  scope.onmessage?.({ data: { type: 'cancel', jobId: 'missing' } });
  assert.equal(posted, 0);
});
