// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  XRPL_FULL_HISTORY_NODES,
  backoffMs,
  createXrplRpc,
  isRateLimitError,
  iterateAccountTx,
  type XrplRpc,
  type XrplSocket,
} from '../src/dex/xrpl-nodes.ts';

class FakeSocket implements XrplSocket {
  private onMessageCb: ((data: string) => void) | null = null;
  private onCloseCb: (() => void) | null = null;
  private respond: (raw: string, socket: FakeSocket) => void;
  closed = false;

  constructor(respond: (raw: string, socket: FakeSocket) => void) {
    this.respond = respond;
  }

  send(data: string): void {
    this.respond(data, this);
  }

  close(): void {
    this.closed = true;
    this.onCloseCb?.();
  }

  onMessage(cb: (data: string) => void): void {
    this.onMessageCb = cb;
  }

  onClose(cb: () => void): void {
    this.onCloseCb = cb;
  }

  onError(): void {}

  emit(payload: unknown): void {
    this.onMessageCb?.(JSON.stringify(payload));
  }
}

test('full-history nodes stay in the public failover order', () => {
  assert.deepEqual(XRPL_FULL_HISTORY_NODES, [
    'wss://xrplcluster.com',
    'wss://honeycluster.io',
    'wss://s2.ripple.com',
    'wss://s1.ripple.com',
  ]);
});

test('rate limits and backoff', () => {
  assert.equal(isRateLimitError('slowDown: too much load'), true);
  assert.equal(isRateLimitError('tooBusy'), true);
  assert.equal(isRateLimitError('HTTP 429 rate limit'), true);
  assert.equal(isRateLimitError('actNotFound'), false);
  assert.equal(backoffMs(0), 200);
  assert.equal(backoffMs(1), 400);
  assert.equal(backoffMs(2), 800);
  assert.equal(backoffMs(10), 4_000);
});

test('a rate-limited node retries with backoff before succeeding', async () => {
  const sleeps: number[] = [];
  let hits = 0;
  const rpc = createXrplRpc({
    nodes: ['wss://a', 'wss://b'],
    attemptsPerNode: 3,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    connect: async () =>
      new FakeSocket((raw, socket) => {
        const msg = JSON.parse(raw) as { id: number; command: string };
        hits += 1;
        if (hits < 3) socket.emit({ id: msg.id, status: 'error', error: 'slowDown', error_message: 'too much load' });
        else socket.emit({ id: msg.id, status: 'success', result: { command: msg.command, hits } });
      }),
  });
  const result = await rpc.request<{ hits: number }>('account_tx', { account: 'rTest' });
  assert.equal(result.hits, 3);
  assert.deepEqual(sleeps, [200, 400]);
  rpc.close();
});

test('rate limits fail over to the next node', async () => {
  const used: string[] = [];
  const rpc = createXrplRpc({
    nodes: ['wss://a', 'wss://b'],
    attemptsPerNode: 3,
    sleep: async () => {},
    connect: async (url) =>
      new FakeSocket((raw, socket) => {
        const msg = JSON.parse(raw) as { id: number };
        used.push(url);
        if (url === 'wss://a') socket.emit({ id: msg.id, status: 'error', error: 'tooBusy' });
        else socket.emit({ id: msg.id, status: 'success', result: { ok: true } });
      }),
  });
  const result = await rpc.request<{ ok: boolean }>('server_info', {});
  assert.equal(result.ok, true);
  assert.equal(used.filter((url) => url === 'wss://a').length, 3);
  assert.equal(used.at(-1), 'wss://b');
  rpc.close();
});

test('a dead socket fails over without backoff', async () => {
  const sleeps: number[] = [];
  const rpc = createXrplRpc({
    nodes: ['wss://a', 'wss://b'],
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    connect: async (url) => {
      if (url === 'wss://a') throw new Error('socket error');
      return new FakeSocket((raw, socket) => {
        const msg = JSON.parse(raw) as { id: number };
        socket.emit({ id: msg.id, type: 'response', result: { node: 'b' } });
      });
    },
  });
  const result = await rpc.request<{ node: string }>('ping', {});
  assert.equal(result.node, 'b');
  assert.deepEqual(sleeps, []);
  rpc.close();
});

test('every node failing raises the last error', async () => {
  const rpc = createXrplRpc({
    nodes: ['wss://a', 'wss://b'],
    attemptsPerNode: 1,
    sleep: async () => {},
    connect: async () => {
      throw new Error('connect timeout');
    },
  });
  await assert.rejects(() => rpc.request('account_tx', {}), /connect timeout/);
  rpc.close();
});

test('unsolicited socket messages are ignored', async () => {
  const rpc = createXrplRpc({
    nodes: ['wss://a'],
    connect: async () =>
      new FakeSocket((raw, socket) => {
        const msg = JSON.parse(raw) as { id: number };
        socket.emit({ type: 'ledgerClosed', ledger_index: 1 });
        socket.emit({ id: msg.id, status: 'success', result: { transactions: [1] } });
      }),
  });
  const result = await rpc.request<{ transactions: number[] }>('account_tx', { account: 'r' });
  assert.deepEqual(result.transactions, [1]);
  rpc.close();
});

test('account_tx follows markers with no 2000 cap', async () => {
  let page = 0;
  const seen: unknown[] = [];
  const rpc: XrplRpc = {
    async request(_command, params) {
      page += 1;
      seen.push(params?.marker);
      const transactions = Array.from({ length: 200 }, (_, i) => (page - 1) * 200 + i);
      return { transactions, marker: page < 15 ? { page } : undefined };
    },
    close() {},
  };
  const all: unknown[] = [];
  for await (const batch of iterateAccountTx(rpc, { account: 'rTest', limit: 200 })) all.push(...batch.transactions);
  assert.equal(all.length, 3_000);
  assert.equal(all[0], 0);
  assert.equal(all.at(-1), 2_999);
  assert.equal(seen[0], undefined);
  assert.deepEqual(seen[1], { page: 1 });
});

test('a repeated marker ends paging', async () => {
  let calls = 0;
  const rpc: XrplRpc = {
    async request() {
      calls += 1;
      return { transactions: [calls], marker: { stuck: true } };
    },
    close() {},
  };
  const pages = [];
  for await (const batch of iterateAccountTx(rpc, { account: 'rTest' })) pages.push(batch);
  assert.equal(pages.length, 2);
  assert.equal(pages[1]!.done, true);
  assert.equal(calls, 2);
});
