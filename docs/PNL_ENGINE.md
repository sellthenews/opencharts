# On-chain PnL engine

The watch-wallet panel can keep calling the old helpers. New UI should use `subscribe`, which walks full XRPL history on public nodes, caches it, and reports weighted-average-cost PnL from a worker.

```ts
import { subscribe, type PnlProgress, type PnlReport } from '../src/dex/wallet-pnl';

const sub = subscribe(
  address,
  (progress: PnlProgress) => {
    // progress.phase: 'cache' | 'newer' | 'history' | 'prices' | 'done'
    // progress.partial history is progress.historyComplete === false
  },
  (report: PnlReport) => {
    // Called after the cache, after every account_tx page, and after USD marks.
    // Replace the panel from `report` each time. `report.partial` is true until
    // the backward walk reaches the account's first transaction.
  },
  { onError(err) { /* invalid address or every node failed */ } },
);

sub.unsubscribe();
```

Pass `mode: 'inline'` only in tests. In the browser the default is a module worker (`src/dex/pnl-worker.ts`). Optional `marks`, `prices` (`TokenPrice`), and `balances` override what the engine reads from the ledger. `discover` defaults to true and fills those from `account_lines`, `book_offers`, and the XRP/RLUSD AMM.

## Nodes and cache

`account_tx` uses full-history WebSockets, in order: `wss://xrplcluster.com`, `wss://honeycluster.io`, `wss://s2.ripple.com`, `wss://s1.ripple.com`. Rate limits (`slowDown`, `tooBusy`) retry on the same node with backoff (200ms, 400ms, 800ms, cap 4s) and then fail over. There is no 2,000-transaction cap.

The first cold page is 80 transactions with a 1.8s timeout so a report can render before older pages finish. Later pages are 200. Parsed transactions are stored in IndexedDB (`opencharts-pnl`). The next visit only asks for ledgers at or above the newest stored ledger, and continues the backward walk only when `historyComplete` is still false. Boundary ledgers are refetched and deduped by hash.

## What a report contains

| Field | Meaning |
| --- | --- |
| `realizedXrp`, `unrealizedXrp`, `totalPnlXrp` | XRP PnL. Total is the sum of the other two. |
| `realizedUsd`, `unrealizedUsd`, `totalPnlUsd` | Same figures times RLUSD per XRP. `null` when no rate exists. |
| `usdEstimated` | True when a USD figure used a print farther than 800 ledgers from the trade, or a token/token price taken from the current book. |
| `totalLossesXrp` | Sum of losing closes plus network fees that were not part of a fill. Positive number. |
| `feesXrp` | Every fee the wallet paid, including fees folded into cost basis. |
| `winRate` | Winning closes / closes. PnL `>= 0` is a win. `null` if nothing closed. |
| `profitFactor` | Gross profit / gross loss. `Infinity` when there is profit and no loss (`JSON.stringify` turns that into `null`). `null` when there is no activity. |
| `bestTrade`, `worstTrade` | Closed sells with the highest and lowest `pnlXrp`. |
| `bestToken`, `worstToken` | Tokens with the highest and lowest realized + unrealized XRP. |
| `tokens` | One row per token that moved. |
| `partial`, `historyComplete` | History is still walking when `partial` is true. |
| `transactions`, `closedTrades` | Parsed txs in the report, and how many of them closed a lot. |

Each `tokens` row:

| Field | Meaning |
| --- | --- |
| `bought`, `sold` | Token quantity bought and sold. Transfers are not sells. Airdrops are not buys. |
| `avgBuy`, `avgSell` | XRP per token. `avgBuy` includes fees paid on the buy. `avgSell` is net of the sell fee. `null` when that side did not happen. |
| `remaining` | Live `account_lines` balance when discovery succeeded, otherwise the reconstructed lot. |
| `realizedXrp`, `unrealizedXrp` | WAC PnL for this token. |
| `realizedUsd`, `unrealizedUsd` | Same, in RLUSD. |
| `roiPct` | `(realized + unrealized) / XRP spent on buys * 100`. `null` when nothing was spent (airdrop). |
| `flags` | Includes `'airdrop/transfer'` when tokens arrived without a trade. |

## How the lots are built

Fills come from the wallet's balance changes in transaction metadata, not from `SendMax` or `Amount`. `delivered_amount` is used only when the wallet is the destination and the receive line is missing. A resting Offer does not move `AccountRoot.Balance` until it fills, so a partial fill is the balance delta, and placing or cancelling an offer is not a trade.

- Two assets moving is a swap (OfferCreate, AMM payment, or a multi-hop path). If one side is XRP, that amount is the cost. If one side is RLUSD (`rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De`), it converts at the nearest on-ledger RLUSD/XRP print. Anything else uses the current XRP book and is marked estimated.
- A token that arrives alone is basis 0 and gets the airdrop/transfer flag.
- A token that leaves alone is removed at its average cost and does not realize PnL.
- A two-sided AMM deposit prices the spent token when a mark exists and gives the LP token that cost plus the XRP put in. A withdraw does the reverse. When the other token has no price, basis moves across and is not booked as a sale.
- The wallet's own fee is added to the cost of assets bought in that transaction, subtracted from sell proceeds, or realized immediately when the transaction did not trade. Failed `tec` transactions keep the fee and drop the balance lines.
- USD for a close is `pnlXrp` times RLUSD per XRP near that ledger. The wallet's own XRP/RLUSD fills are exact prints. The live book is exact for unrealized marks and estimated for trades more than 800 ledgers away. The RLUSD AMM account `rhWTXC2m2gGGA9WozUaoMm6kLAVPb1tcS3` supplies extra prints while history is already on screen.

## Other exports

Still used by the current panel, unchanged:

`DEMO_WHALE_WALLET`, `WALLET_TX_CAP`, `assetKey`, `isClassicAddress`, `fillsFromTransactions`, `computeWalletPnl`, `pairTrades`, `collectAccountTx`, `loadWalletTransactions`, and the types `AssetRef`, `TradeFill`, `TokenPrice`, `Holding`, `ClosedMove`, `AssetRow`, `WalletPnl`, `ChartMark`.

Direct use without a subscription:

- `parseWalletTx(raw, address)` — one `account_tx` row.
- `computePnl({ address, txs, marks, balances, samples, currentRlusdPerXrp, currentLedger, historyComplete })` — pure WAC.
- `streamPnl(address, { progress, result }, options)` — same walk `subscribe` runs inline.

Node list: `XRPL_FULL_HISTORY_NODES` in `src/dex/xrpl-nodes.ts`.
