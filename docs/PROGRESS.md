# Swapwick progress

Source of truth for the queued cleanup, QA, themes, spec-gap, and redesign.
On resume, continue from the first item that is not `done`. Do not redo `done` items.

Status values: `done` (merged to main), `in-progress` (code on the working branch, not merged), `todo`.

Branch for the open work: `cursor/xrpl-cleanup-qa-7b9b` (not merged). Latest main is still the xApp commit (`6f93f25`, PR #30).

## Queue

| # | Item | Status | Notes |
| --- | --- | --- | --- |
| 1 | Cleanup leftovers (CEX, stocks, Yahoo, Gecko networks, dead sources) | in-progress | Code is on the branch, uncommitted until this checkpoint. Not merged. |
| 2 | QA (build, unit, e2e, browser 1440 / 390 / `?xapp=1`) | in-progress | `npm run build` and unit tests (111) pass. Full e2e is not green. Browser QA not done. |
| 3 | Xaman-only wallet | in-progress | Adapters and the picker are removed in the working tree. Not merged. |
| 4 | Themes: Terminal + Glass | todo | Glass is the default. Terminal matches `design-target.jpg`. CSS variables on `[data-theme]`, header toggle, `localStorage`, xApp too. Chart area stays solid. |
| 5 | Spec-gap 1 Share Flex Card | todo | PNG of the PnL result plus the Swapwick logo, share to X. On Best/Worst cards. |
| 6 | Spec-gap 2 Order Book limit orders | todo | Book tab and a separate Trade limit form exist. The book tab itself does not place a 0-fee limit. |
| 7 | Spec-gap 3 Anti-scam confirm | done | Already on main from the RWA work. Swap stays disabled until “I understand the risk” when the ticker looks like a known stock and the issuer is not the verified RWA. Do not redo. |
| 8 | Spec-gap 4 Quick Swap summary lines | todo | Preview has slippage, Swapwick fee, and network drops. Still missing Rate, Price Impact %, fee as % + token + USD (or green `0% Free` on limits), and network fee written as ~0.000012 XRP. |
| 9 | Spec-gap 5 xApp fee above confirm | todo | 0.20% must sit directly above the confirm button in xApp. |
| 10 | Spec-gap 6 Header chrome | todo | Badge `XRPL • Xahau • RWA Terminal`, `/` focuses pair search, XRPL/Xahau node status with a green dot. |
| 11 | Spec-gap 7 AGPL footer and GitHub | done | Footer and settings already link AGPL-3.0 and `github.com/sellthenews/opencharts`. Do not redo. |
| 12 | Spec-gap 8 Markets tabs | todo | All / XRPL DEX / Tokenized Stocks (RWA) / Xahau, AMM/RWA/XAHAU badges, row click changes the chart. RWA lists only `verifiedRWA` (RLUSD) with empty text `More verified RWA coming`. |
| 13 | Spec-gap 9 RSI, MACD, four scales | in-progress | Log, percent, indexed-to-100, and invert already exist. RSI and MACD are indicators, not default panes under the price chart. |
| 14 | Spec-gap 10 Mobile bottom nav | in-progress | Phone dock and xApp tabs exist. 390px e2e is not green (chart often errors before layout asserts). |
| 15 | Redesign layout (`design-target.jpg`) | todo | Header, left tool rail, center chart, right markets + Quick Swap. Do this after cleanup is merged. |
| 16 | Portfolio PnL panel (full mockup) | in-progress | Read-only Watch Wallet, demo whale `rHW8GSv6qxsdu1cBqnzErLefVfbvSSSB5J`, B/S markers, and a basic PnL panel are on main. KPI cards, Best/Worst, sortable asset table, and Locate on Chart are still the redesign. |
| 17 | RWA tab | todo | Verified-RWA badge and anti-scam banner are on main. The markets RWA tab is not. |

## Cleanup detail (item 1)

Done in the working tree:

- Symbol search is XRPL and Xahau only. Stocks, crypto, and CEX tabs and the XRPN toggle are gone.
- Dead modules removed: `src/sources/binance.ts`, `kraken.ts`, `coinbase.ts`, `bitstamp.ts`, `yahoo.ts`, `treasury.ts`, `stock-bars.ts`, `stock-index.ts`, `src/live/kraken-ws.ts`, `src/config/wallets.ts`, `unit/stock-catalog.test.ts`.
- `geckoterminal.ts` stays because `dex.ts` and `unit/dex.test.ts` still import it. XRPL/Xahau candle loads use the ledger, not GeckoTerminal. Icons for those pairs use XRPL meta, not Gecko.
- README describes the XRPL/Xahau terminal. Landing hero copy no longer advertises stocks. Footer credit is XRPL · Xahau.
- First chart paint no longer waits on a long `account_tx` history. It samples recent ledger prices with one attempt and a 12s budget, and retries the first quote.
- Compare overlay splits `source:pair` on the first colon so DEX ids with colons work.
- E2E defaults point at the XRPL XRP/RLUSD pair. The stocks specs only assert those tabs are gone.

Not done:

- Full `npm run test:e2e` has not passed.
- No PR and no merge.

## Xaman-only detail (item 3)

Done in the working tree:

- Connect is one button and calls Xaman. No wallet menu.
- Crossmark, GemWallet, and WalletConnect code and the `WALLETCONNECT_ENABLED` flag are gone.
- Docs no longer tell the operator to add WalletConnect or list those wallets as Swapwick options.
- XRPL market swaps still batch the offer and the fee. Xahau still uses a second signature after `tesSUCCESS`, because Batch is XRPL-only. That path is still used. Do not delete it.

## QA notes (item 2)

Passed recently: build, 111 unit tests, and these Playwright specs when the ledger node answered: chart types, intro (chart opens, intro stays hidden), dex mode, dex search, dex network, fib anchor stability, chart interaction snap, chart trend persistence.

Still failing or flaky:

- `draw-style.spec.ts`: style bar is about 110px below the chart corner (favorites bar), expected under 10.
- `ohlc-pill.spec.ts`: phone legend label is not below the pill (`labelBelow` false).
- `live.spec.ts` and some mobile specs: `#app` stays `data-ready=false` and `data-live=error` when XRPL RPC is rate-limited. Not a layout result yet.
- Browser pass at 1440, 390, and `?xapp=1` has not been done. No screenshots in the report.

## Explicitly out of this cleanup

Do not change Fibonacci math, fee bps, `PROMO_FREE_MODE` (false), whale tiers (15 / 10 bps), or the XRPL Batch wrapper except to fix a bug. `FEE_WALLET` stays the support address.
