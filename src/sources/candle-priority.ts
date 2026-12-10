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

/** Resolves immediately when no candle load is in flight. */
export function afterCandleLoad(): Promise<void> {
  if (depth === 0) return Promise.resolve();
  return new Promise((resolve) => {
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
}
