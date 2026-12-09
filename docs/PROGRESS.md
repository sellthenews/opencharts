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
| 4 | Xaman xApp compliance | todo | After cleanup merges, before submission. Map every docs.xaman.dev requirement in `docs/XAMAN_XAPP.md` and implement gaps (transparent html/body, `xAppStyle`, no Connect flow inside the xApp, privacy + terms links, fees before sign, no seed entry). |
| 5 | One-tap TrustSet | todo | Before Xaman submission, right after compliance. If the user has no trust line for the target token, an Add token button signs a TrustSet with `openSignRequest`, then the swap continues. |
| 6 | XRP reserve warning | todo | Before submission. Show base reserve + owner reserve and spendable XRP before signing. Block the sign when spendable XRP is not enough. |
| 7 | Swap result screen | todo | Before submission. Success or fail, with a plain-language reason for `tecPATH_PARTIAL`, `tecUNFUNDED_OFFER`, `tecNO_LINE`, `tecINSUF_RESERVE`, `tefPAST_SEQ`, and an explorer link. |
| 8 | Full portfolio PnL | in-progress | **#1 product feature. Must ship before the Xaman review**, immediately after compliance and items 5–7, and before themes or the redesign. Basic Watch Wallet, demo whale `rHW8GSv6qxsdu1cBqnzErLefVfbvSSSB5J`, B/S markers, and a simple panel are already on main. Still required: total PnL realized + unrealized in XRP and USD; per-token table for every token ever held (bought, sold, avg buy, avg sell, remaining, realized, unrealized, ROI %, green/red); sum of losses; win rate; best and worst token and trade. WAC must include AMM swaps, partial fills, multi-hop paths, and fees, with unit tests for those edges. Same panel for a connected Xaman account, a watch address, and the xApp PnL tab. Speed: cache parsed history per address in IndexedDB and fetch only ledgers newer than the cache; paginate `account_tx` with no 2000 cap, show first results within about 2s and a progress bar while older pages load; compute PnL in a Web Worker; use the XRPL fallback nodes on rate-limit. Accuracy: tokens received without a trade (airdrop or transfer in) have cost basis 0 and an airdrop/transfer label; transfers out are not sales; USD uses the on-chain XRP/RLUSD rate at that tx's ledger time (no external API); show a note when a value is estimated. Unit-test each of those cases. |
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

Do not change Fibonacci math, fee bps, `PROMO_FREE_MODE` (false), whale tiers (15 / 10 bps), or the XRPL Batch wrapper except to fix a bug. `FEE_WALLET` stays the support address.
