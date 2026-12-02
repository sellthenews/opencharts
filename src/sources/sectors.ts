// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/** One sector list for search badges and the sector filter. */
export const SECTORS = [
  'Technology',
  'Financials',
  'Healthcare',
  'Energy',
  'Consumer Cyclical',
  'Consumer Defensive',
  'Industrials',
  'Basic Materials',
  'Utilities',
  'Communication Services',
  'Real Estate',
] as const;

export type Sector = (typeof SECTORS)[number];

const SECTOR_SET = new Set<string>(SECTORS);

/** Aliases that used to show up as duplicate labels. */
const ALIASES: Record<string, Sector> = {
  tech: 'Technology',
  technology: 'Technology',
  'information technology': 'Technology',
  'information tech': 'Technology',
  financials: 'Financials',
  'financial services': 'Financials',
  finance: 'Financials',
  banks: 'Financials',
  bank: 'Financials',
  insurance: 'Financials',
  healthcare: 'Healthcare',
  'health care': 'Healthcare',
  energy: 'Energy',
  'consumer cyclical': 'Consumer Cyclical',
  'consumer discretionary': 'Consumer Cyclical',
  discretionary: 'Consumer Cyclical',
  'consumer defensive': 'Consumer Defensive',
  'consumer staples': 'Consumer Defensive',
  staples: 'Consumer Defensive',
  industrials: 'Industrials',
  industrial: 'Industrials',
  'basic materials': 'Basic Materials',
  materials: 'Basic Materials',
  'basic resources': 'Basic Materials',
  utilities: 'Utilities',
  utility: 'Utilities',
  'communication services': 'Communication Services',
  'communication service': 'Communication Services',
  communications: 'Communication Services',
  communication: 'Communication Services',
  telecommunications: 'Communication Services',
  telecommunication: 'Communication Services',
  telecom: 'Communication Services',
  'real estate': 'Real Estate',
  realty: 'Real Estate',
};

export function canonicalSector(raw: string | undefined | null): Sector | undefined {
  if (!raw) return undefined;
  const key = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!key) return undefined;
  if (ALIASES[key]) return ALIASES[key];
  for (const sector of SECTORS) {
    if (sector.toLowerCase() === key) return sector;
  }
  if (SECTOR_SET.has(raw.trim())) return raw.trim() as Sector;
  return undefined;
}
