// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

export const THEME_KEY = 'opencharts:theme';

export const THEME_NAMES = ['swapwick'] as const;

export type ThemeName = (typeof THEME_NAMES)[number];

export function isThemeName(value: unknown): value is ThemeName {
  return value === 'swapwick';
}

export function loadTheme(): ThemeName {
  try {
    localStorage.setItem(THEME_KEY, 'swapwick');
  } catch {
    /* ignore */
  }
  return 'swapwick';
}

export function isLightTheme(_name?: string | null): boolean {
  return false;
}

export function cssVar(name: string, fallback = ''): string {
  if (typeof document === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function themeColorMeta(_theme?: ThemeName): string {
  return '#0b0f17';
}
