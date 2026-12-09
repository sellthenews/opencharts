// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Full-history XRPL WebSocket nodes, in the order they are tried.
 * account_tx needs a full-history server; these four are public and free.
 */
export const XRPL_FULL_HISTORY_NODES = [
  'wss://xrplcluster.com',
  'wss://honeycluster.io',
  'wss://s2.ripple.com',
  'wss://s1.ripple.com',
] as const;

const DEFAULT_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_MS = 8_000;
const CONNECT_TIMEOUT_MS = 4_000;

export function isRateLimitError(message: string): boolean {
  return /slowDown|tooBusy|rate.?limit|too many requests|server load|overloaded|wsText/i.test(message);
}

/** Exponential backoff capped at 4s. Attempt 0 waits 200ms. */
export function backoffMs(attempt: number): number {
  const n = Number.isFinite(attempt) && attempt > 0 ? attempt : 0;
  return Math.min(200 * 2 ** n, 4_000);
}

export interface XrplSocket {
  send(data: string): void;
  close(): void;
  onMessage(cb: (data: string) => void): void;
  onClose(cb: () => void): void;
  onError(cb: (err: unknown) => void): void;
}

export type SocketFactory = (url: string) => Promise<XrplSocket>;

export interface XrplRequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface XrplRpc {
  request<T = Record<string, unknown>>(command: string, params?: Record<string, unknown>, opts?: XrplRequestOptions): Promise<T>;
  close(): void;
}

export interface XrplRpcOptions {
  nodes?: readonly string[];
  connect?: SocketFactory;
  sleep?: (ms: number) => Promise<void>;
  /** Rate-limit retries on one node before failing over. */
  attemptsPerNode?: number;
  timeoutMs?: number;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  abort: () => void;
}

interface Conn {
  url: string;
  socket: XrplSocket;
  pending: Map<number, Pending>;
  dead: boolean;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err ?? '');
}

function abortError(): Error {
  const err = new Error('aborted');
  err.name = 'AbortError';
  return err;
}

export function browserSocketFactory(url: string): Promise<XrplSocket> {
  return new Promise((resolve, reject) => {
    const WS = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
    if (!WS) {
      reject(new Error('WebSocket is not available'));
      return;
    }
    const ws = new WS(url);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`connect timeout ${url}`));
    }, CONNECT_TIMEOUT_MS);
    const fail = () => {
      clearTimeout(timer);
      ws.close();
      reject(new Error(`socket error ${url}`));
    };
    ws.addEventListener('error', fail);
    ws.addEventListener(
      'open',
      () => {
        clearTimeout(timer);
        ws.removeEventListener('error', fail);
        resolve({
          send: (data) => ws.send(data),
          close: () => ws.close(),
          onMessage: (cb) => {
            ws.addEventListener('message', (ev) => cb(typeof ev.data === 'string' ? ev.data : String(ev.data)));
          },
          onClose: (cb) => ws.addEventListener('close', () => cb()),
          onError: (cb) => ws.addEventListener('error', () => cb(new Error(`socket error ${url}`))),
        });
      },
      { once: true },
    );
  });
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createXrplRpc(opts: XrplRpcOptions = {}): XrplRpc {
  const nodes = opts.nodes?.length ? [...opts.nodes] : [...XRPL_FULL_HISTORY_NODES];
  const connect = opts.connect ?? browserSocketFactory;
  const sleep = opts.sleep ?? defaultSleep;
  const attempts = opts.attemptsPerNode ?? DEFAULT_ATTEMPTS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const conns = new Map<string, Promise<Conn>>();
  let seq = 0;
  let closed = false;

  function drop(url: string, conn: Conn, err: Error): void {
    if (conn.dead) return;
    conn.dead = true;
    if (conns.get(url)) conns.delete(url);
    for (const pending of conn.pending.values()) {
      clearTimeout(pending.timer);
      pending.abort();
      pending.reject(err);
    }
    conn.pending.clear();
    try {
      conn.socket.close();
    } catch {
      /* already closed */
    }
  }

  function open(url: string): Promise<Conn> {
    const existing = conns.get(url);
    if (existing) return existing;
    const created = connect(url).then((socket) => {
      const conn: Conn = { url, socket, pending: new Map(), dead: false };
      socket.onMessage((raw) => {
        let msg: { id?: number | string; status?: string; error?: string; error_message?: string; result?: unknown };
        try {
          msg = JSON.parse(raw) as typeof msg;
        } catch {
          return;
        }
        if (msg.id == null) return;
        const pending = conn.pending.get(Number(msg.id));
        if (!pending) return;
        conn.pending.delete(Number(msg.id));
        clearTimeout(pending.timer);
        pending.abort();
        const nested = msg.result as { status?: string; error?: string; error_message?: string } | null;
        if (msg.status === 'error' || msg.error || nested?.status === 'error' || nested?.error) {
          const text = [msg.error, msg.error_message, nested?.error, nested?.error_message].filter(Boolean).join(': ');
          pending.reject(new Error(text || 'XRPL RPC error'));
          return;
        }
        pending.resolve(msg.result ?? {});
      });
      socket.onClose(() => drop(url, conn, new Error(`socket closed ${url}`)));
      socket.onError((err) => drop(url, conn, new Error(errorMessage(err) || `socket error ${url}`)));
      return conn;
    });
    conns.set(url, created);
    created.catch(() => {
      if (conns.get(url) === created) conns.delete(url);
    });
    return created;
  }

  async function call(conn: Conn, command: string, params: Record<string, unknown>, ms: number, signal?: AbortSignal): Promise<unknown> {
    if (signal?.aborted) throw abortError();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const pending: Pending = {
        resolve: (value) => resolve(value),
        reject,
        timer: setTimeout(() => {
          conn.pending.delete(id);
          reject(new Error(`timeout ${conn.url}`));
        }, ms),
        abort: () => undefined,
      };
      const onAbort = () => {
        clearTimeout(pending.timer);
        conn.pending.delete(id);
        reject(abortError());
      };
      pending.abort = () => signal?.removeEventListener('abort', onAbort);
      signal?.addEventListener('abort', onAbort, { once: true });
      conn.pending.set(id, pending);
      try {
        conn.socket.send(JSON.stringify({ ...params, command, id }));
      } catch (err) {
        clearTimeout(pending.timer);
        conn.pending.delete(id);
        pending.abort();
        reject(err instanceof Error ? err : new Error(errorMessage(err)));
      }
    });
  }

  async function request<T>(command: string, params: Record<string, unknown> = {}, req: XrplRequestOptions = {}): Promise<T> {
    if (closed) throw new Error('XRPL RPC closed');
    if (req.signal?.aborted) throw abortError();
    let last: Error | null = null;
    for (const url of nodes) {
      if (req.signal?.aborted) throw abortError();
      for (let attempt = 0; attempt < attempts; attempt++) {
        try {
          const conn = await open(url);
          const result = await call(conn, command, params, req.timeoutMs ?? timeoutMs, req.signal);
          return result as T;
        } catch (err) {
          const wrapped = err instanceof Error ? err : new Error(errorMessage(err));
          last = wrapped;
          if (wrapped.name === 'AbortError') throw wrapped;
          const limited = isRateLimitError(wrapped.message);
          if (limited && attempt < attempts - 1) {
            await sleep(backoffMs(attempt));
            continue;
          }
          break;
        }
      }
    }
    throw last ?? new Error('XRPL nodes unavailable');
  }

  return {
    request,
    close() {
      closed = true;
      for (const [url, pending] of conns) {
        conns.delete(url);
        void pending.then((conn) => drop(url, conn, new Error('XRPL RPC closed'))).catch(() => undefined);
      }
    },
  };
}

export interface AccountTxSpec {
  account: string;
  ledgerMin?: number;
  ledgerMax?: number;
  forward?: boolean;
  limit?: number | ((pageIndex: number) => number);
  signal?: AbortSignal;
  /** Per page. A function receives the zero-based page index. */
  timeoutMs?: number | ((pageIndex: number) => number);
  maxPages?: number;
}

export interface AccountTxPage {
  transactions: unknown[];
  marker?: unknown;
  done: boolean;
}

/** Every account_tx page. Stops when the marker is gone, repeated, or the page is empty. No transaction cap. */
export async function* iterateAccountTx(rpc: XrplRpc, spec: AccountTxSpec): AsyncGenerator<AccountTxPage> {
  let marker: unknown;
  const seen = new Set<string>();
  const maxPages = spec.maxPages ?? Number.POSITIVE_INFINITY;
  for (let page = 0; page < maxPages; page++) {
    if (spec.signal?.aborted) {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    }
    const params: Record<string, unknown> = {
      account: spec.account,
      ledger_index_min: spec.ledgerMin ?? -1,
      ledger_index_max: spec.ledgerMax ?? -1,
      forward: Boolean(spec.forward),
      limit: typeof spec.limit === 'function' ? spec.limit(page) : (spec.limit ?? 200),
      binary: false,
    };
    if (marker != null) params.marker = marker;
    const timeoutMs = typeof spec.timeoutMs === 'function' ? spec.timeoutMs(page) : spec.timeoutMs;
    const res = await rpc.request<{ transactions?: unknown[]; marker?: unknown }>('account_tx', params, {
      timeoutMs,
      signal: spec.signal,
    });
    const transactions = Array.isArray(res.transactions) ? res.transactions : [];
    const next = res.marker;
    const key = next == null ? '' : JSON.stringify(next);
    const repeated = next != null && seen.has(key);
    if (next != null) seen.add(key);
    const done = next == null || transactions.length === 0 || repeated;
    yield { transactions, marker: next, done };
    if (done) return;
    marker = next;
  }
}
