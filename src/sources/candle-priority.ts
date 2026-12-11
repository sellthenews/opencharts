// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * The live order book waits until the candle history request has painted.
 * The snapshot book stays on screen during that wait. A stuck history
 * request must not hold the book forever.
 */

const RELEASE_MS = 8_000;

let depth = 0;
let waiters: Array<() => void> = [];
let shellGate: Promise<void> = Promise.resolve();
let releaseShellHold: (() => void) | null = null;

function flush(): void {
  const pending = waiters;
  waiters = [];
  for (const resolve of pending) resolve();
}

export function beginCandleLoad(): void {
  depth += 1;
}

export function endCandleLoad(): void {
  depth = Math.max(0, depth - 1);
  if (depth === 0) flush();
}

export function candleLoadPending(): boolean {
  return depth > 0;
}

/**
 * The xApp paints the snapshot book before main.js arrives. Hold the live
 * ledger book until that script releases it, so the book requests do not
 * share the pipe with the shell. A stuck shell must not hold the book forever.
 */
export function holdLiveBookForShell(): void {
  if (releaseShellHold) return;
  let release!: () => void;
  shellGate = new Promise((resolve) => {
    release = () => resolve();
  });
  const timer = setTimeout(release, RELEASE_MS);
  releaseShellHold = () => {
    clearTimeout(timer);
    release();
    releaseShellHold = null;
  };
}

export function releaseLiveBookShell(): void {
  releaseShellHold?.();
}

/** Resolves immediately when no candle load is in flight. */
export function afterCandleLoad(): Promise<void> {
  const candles = depth === 0
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          waiters = waiters.filter((fn) => fn !== done);
          resolve();
        }, RELEASE_MS);
        const done = (): void => {
          clearTimeout(timer);
          resolve();
        };
        waiters.push(done);
      });
  return shellGate.then(() => candles);
}
