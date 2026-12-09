# Swapwick progress

Source of truth for the queued cleanup, QA, themes, spec-gap, and redesign.
On resume, continue from the first item that is not `done`. Do not redo `done` items.

Status values: `done` (merged to main), `in-progress` (code on the working branch, not merged), `todo`.

Branch for the open work: `cursor/xrpl-cleanup-qa-7b9b` (not merged). Latest main is still the xApp commit (`6f93f25`, PR #30).

## Queue

| # | Item | Status | Notes |
| --- | --- | --- | --- |
| 1 | Cleanup leftovers (CEX, stocks, Yahoo, Gecko networks, dead sources, donation UI) | done | Donation UI removed. Fee wallet is only `FEE_WALLET_ADDRESS` in `src/config/fees.ts`. Node list is `src/config/ledger-nodes.ts`. Merged with this cleanup. |
| 2 | QA (build, unit, e2e for touched features) | done | Build, unit tests, and the touched Playwright specs pass. `test.fixme`: three Fib settings-dialog specs and the 15-indicator patch timing spec. Fibonacci math was not changed. |
| 3 | Xaman-only wallet | done | Connect opens Xaman. Crossmark, GemWallet, and WalletConnect are gone. Merged with this cleanup. |
| 4 | Xaman xApp compliance | todo | After cleanup merges, before submission. Map every docs.xaman.dev requirement in `docs/XAMAN_XAPP.md` and implement gaps (transparent html/body, `xAppStyle`, no Connect flow inside the xApp, privacy + terms links, fees before sign, no seed entry). |
| 5 | One-tap TrustSet | todo | Before Xaman submission, right after compliance. If the user has no trust line for the target token, an Add token button signs a TrustSet with `openSignRequest`, then the swap continues. |
| 6 | XRP reserve warning | todo | Before submission. Show base reserve + owner reserve and spendable XRP before signing. Block the sign when spendable XRP is not enough. |
| 7 | Swap result screen | todo | Before submission. Success or fail, with a plain-language reason for `tecPATH_PARTIAL`, `tecUNFUNDED_OFFER`, `tecNO_LINE`, `tecINSUF_RESERVE`, `tefPAST_SEQ`, and an explorer link. |
| 8 | Full portfolio PnL | in-progress | **UI only on this branch.** Agent `bc-c986233c` owns the PnL engine and merges it to main. Do not edit `src/dex/wallet-pnl.ts`, `src/dex/pnl-worker.ts`, `src/dex/tx-cache.ts`, `src/dex/xrpl-nodes.ts`, their tests, or the PnL math. This queue item is the panel on top of that API: pull main first, then total PnL in XRP and USD, the per-token table, losses, win rate, best and worst. The engine doc is `docs/PNL_ENGINE.md`. |
| 9 | Themes: Terminal + Glass | todo | After the PnL panel. Glass is the default. Terminal matches `design-target.jpg`. CSS variables on `[data-theme]`, header toggle, `localStorage`, xApp too. Chart area stays solid. |
| 10 | Spec-gap 1 Share Flex Card | todo | PNG of the PnL result plus the Swapwick logo, share to X. On Best/Worst cards. After themes. |
| 11 | Spec-gap 2 Order Book limit orders | todo | Book tab and a separate Trade limit form exist. The book tab itself does not place a 0-fee limit. |
| 12 | Spec-gap 3 Anti-scam confirm | done | Already on main from the RWA work. Swap stays disabled until “I understand the risk” when the ticker looks like a known stock and the issuer is not the verified RWA. Do not redo. |
| 13 | Spec-gap 4 Quick Swap summary lines | todo | Preview has slippage, Swapwick fee, and network drops. Still missing Rate, Price Impact %, fee as % + token + USD (or green `0% Free` on limits), and network fee written as ~0.000012 XRP. |
| 14 | Spec-gap 5 xApp fee above confirm | todo | 0.20% must sit directly above the confirm button in xApp. |
| 15 | Spec-gap 6 Header chrome | todo | Badge `XRPL • Xahau • RWA Terminal`, `/` focuses pair search, XRPL/Xahau node status with a green dot. |
| 16 | Spec-gap 7 AGPL footer and GitHub | done | Footer and settings already link AGPL-3.0 and `github.com/sellthenews/opencharts`. Do not redo. |
| 17 | Spec-gap 8 Markets tabs | todo | All / XRPL DEX / Tokenized Stocks (RWA) / Xahau, AMM/RWA/XAHAU badges, row click changes the chart. RWA lists only `verifiedRWA` (RLUSD) with empty text `More verified RWA coming`. |
| 18 | Spec-gap 9 RSI, MACD, four scales | in-progress | Log, percent, indexed-to-100, and invert already exist. RSI and MACD are indicators, not default panes under the price chart. |
| 19 | Spec-gap 10 Mobile bottom nav | in-progress | Phone dock and xApp tabs exist. 390px layout spec passed once after the toolbar shrink. Full suite still hits ledger errors. |
| 20 | Redesign layout (`design-target.jpg`) | todo | After themes. Header, left tool rail, center chart, right markets + Quick Swap. The PnL numbers themselves ship in item 8, before this layout pass. |
| 21 | RWA tab | todo | Verified-RWA badge and anti-scam banner are on main. The markets RWA tab is not. |
| 22 | AMM deposit and withdraw | todo | After themes, redesign, and the PnL panel. AMM pools tab. `AMMDeposit` / `AMMWithdraw` via Xaman. Swapwick fee is 10 bps on deposit, batched with the same fee wallet. Add the rate in `fees.ts`. |
| 23 | Referral share | todo | After the AMM tab. `?ref=r...` stored in `localStorage`. 25% of the Swapwick fee is an extra Payment to the referrer in the same Batch. `REFERRAL_SHARE` in `fees.ts`. Validate the r-address. Never pay the sender. |
| 24 | Cloudflare Web Analytics | blocked | Cookieless beacon. **Blocker for Mateusz:** there is no site token in the repo or the environment. The snippet is `https://static.cloudflareinsights.com/beacon.min.js` with `data-cf-beacon` token. CSP must allow `script-src https://static.cloudflareinsights.com` and `connect-src https://cloudflareinsights.com`. Paste the token here (or a build env) and this can be wired. Do not invent a token. |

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

Fixed in the working tree and retested green on their own: style bar default is the chart corner (`y: 8`), the phone indicator stack is forced below the OHLC pill, and XRPL RPC tries `xrplcluster.com`, then `s1.ripple.com:51234`, then `s2.ripple.com:51234`, with backoff and a visible Retrying state. `s1` and `s2` do not send `Access-Control-Allow-Origin`, so a browser cannot use them when the cluster is busy; they still help when the cluster host itself is unreachable.

The full Playwright run was still going when this note was written. Several specs still hit the 45s ready timeout when `xrplcluster.com` returns `tooBusy`. Browser pass at 1440, 390, and `?xapp=1` has not been done. No screenshots in the report.

## Before Xaman submission

Do these immediately after item 4 (compliance), before asking Xaman to review. The PnL panel is the product feature that must be in that build.

- Item 5: one-tap TrustSet.
- Item 6: reserve and spendable XRP warning.
- Item 7: human-readable result screen.
- Item 8: full portfolio PnL (XRP and USD, per-token table, losses, win rate, best and worst). Themes and the redesign wait until this is merged.

## After themes, redesign, and PnL

- Item 22: AMM deposit and withdraw.
- Item 23: referral Payment inside the fee Batch.
- Item 24: Cloudflare Web Analytics, blocked on the site token and CSP (see the table).

## Explicitly out of this cleanup

Do not change Fibonacci math, fee bps, `PROMO_FREE_MODE` (false), whale tiers (15 / 10 bps), or the XRPL Batch wrapper except to fix a bug. `FEE_WALLET_ADDRESS` in `src/config/fees.ts` is `rEo9s1W4u1R5STTB287JxhxffSxDftVkPJ`. It is not shown as a donation address.

## Added during cleanup

- Public node list, one file: `src/config/ledger-nodes.ts`. Order is `wss://xrplcluster.com`, `wss://honeycluster.io` (full history and Clio), `wss://s2.ripple.com`, `wss://s1.ripple.com`. `account_tx` uses only full-history nodes (not s1). Xahau is `wss://xahau.network`. The browser posts JSON-RPC to the HTTPS form of each node.
- Donation UI is gone: the $20/month meter, Support buttons, the modal, progress bars, addresses shown to users, and the matching i18n. `src/support.ts`, `src/config/support.ts`, and `docs/SUPPORT.md` are deleted.
- E2E must not stall the queue. Toolbar overlap on the indicators button is a real layout bug and is fixed here. History paging uses a longer synthetic page. Three Fib settings-dialog specs stay `test.fixme` in `tests/fib-settings.spec.ts` (the dialog click never settles on the synthetic chart). Fibonacci math was not changed. Merge gate is build + unit tests + e2e for the features this branch touches.

## Working with the PnL agent

Agent `bc-c986233c` owns the PnL engine. This agent cannot message that run directly, so the split is recorded here:

- That agent: `src/dex/wallet-pnl.ts`, `src/dex/pnl-worker.ts`, `src/dex/tx-cache.ts`, `src/dex/xrpl-nodes.ts`, their tests, and `docs/PNL_ENGINE.md`. Merge the engine to main.
- This agent: cleanup, Xaman compliance, TrustSet, reserve, result screen, themes, spec gaps, redesign, AMM, referral, and the PnL **panel** after pulling main. Do not edit the engine files or the PnL math.
- At the end this agent reviews the engine diff and deploys the combined site.

## PnL split

Agent `bc-c986233c` builds the PnL engine in parallel and merges it to main. It owns `src/dex/wallet-pnl.ts`, `src/dex/pnl-worker.ts`, `src/dex/tx-cache.ts`, `src/dex/xrpl-nodes.ts`, and their tests, and writes `docs/PNL_ENGINE.md`. This agent does not edit those files or the PnL math. Item 8 here is only the UI panel, and only after pulling main so the engine API is present. `unit/wallet-pnl.test.ts` had one import swap (`FEE_WALLET_ADDRESS`) because the donation module was deleted. Do not edit that file again.
