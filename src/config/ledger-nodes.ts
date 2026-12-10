// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Swapwick contributors

/**
 * Public ledger nodes, in try order. This is the only node list.
 * `url` is the WebSocket endpoint. `http` is the JSON-RPC POST form of the
 * same node (Ripple's full-history servers publish JSON-RPC on port 51234).
 * account_tx must use a full-history node. s1.ripple.com is not one.
 */
export interface LedgerNode {
  url: string;
  http: string;
  fullHistory: boolean;
}

export const XRPL_NODES: readonly LedgerNode[] = [
  { url: 'wss://xrplcluster.com', http: 'https://xrplcluster.com/', fullHistory: true },
  { url: 'wss://xrpl.ws', http: 'https://xrpl.ws/', fullHistory: true },
  { url: 'wss://honeycluster.io', http: 'https://honeycluster.io/', fullHistory: true },
  { url: 'wss://s2.ripple.com', http: 'https://s2.ripple.com:51234/', fullHistory: true },
  { url: 'wss://s1.ripple.com', http: 'https://s1.ripple.com:51234/', fullHistory: false },
];

export const XAHAU_NODES: readonly LedgerNode[] = [
  { url: 'wss://xahau.network', http: 'https://xahau.network/', fullHistory: true },
];

export function ledgerNodesFor(networkId: string): readonly LedgerNode[] {
  return networkId === 'xahau' ? XAHAU_NODES : XRPL_NODES;
}

/** JSON-RPC URLs in try order. account_tx skips nodes that do not keep full history. */
export function ledgerHttpUrls(networkId: string, method?: string): string[] {
  const nodes = ledgerNodesFor(networkId);
  const list = method === 'account_tx' ? nodes.filter((node) => node.fullHistory) : nodes;
  return list.map((node) => node.http);
}

/** Origins for Content-Security-Policy connect-src (HTTPS JSON-RPC and WSS). */
export function ledgerConnectSources(): string {
  const origins = new Set<string>();
  for (const node of [...XRPL_NODES, ...XAHAU_NODES]) {
    origins.add(node.url);
    origins.add(new URL(node.http).origin);
  }
  return [...origins].join(' ');
}
