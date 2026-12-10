// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/** Move native rows to the front. Everything else keeps its order. */
export function pinNativeFirst<T>(items: readonly T[], isNative: (item: T) => boolean): T[] {
  const head: T[] = [];
  const rest: T[] = [];
  for (const item of items) (isNative(item) ? head : rest).push(item);
  if (!head.length) return items.slice();
  return [...head, ...rest];
}

export function isNativeCode(code: string, issuer: string | undefined, native: string): boolean {
  return !issuer && code.toUpperCase() === native.toUpperCase();
}
