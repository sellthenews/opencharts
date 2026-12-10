// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

export const DIRECTORY_WINDOW = 30;
export const DIRECTORY_ROW_PX = 48;

/** Visible slice of the XRPL directory. The first screen is 30 rows; the rest stay off the DOM. */
export function directoryWindow(count: number, scrollTop: number, rowHeight = DIRECTORY_ROW_PX, size = DIRECTORY_WINDOW): { start: number; end: number } {
  if (count <= 0) return { start: 0, end: 0 };
  const span = Math.max(1, size);
  const maxStart = Math.max(0, count - span);
  const start = Math.max(0, Math.min(maxStart, Math.floor(Math.max(0, scrollTop) / Math.max(1, rowHeight)) - 4));
  return { start, end: Math.min(count, start + span) };
}
