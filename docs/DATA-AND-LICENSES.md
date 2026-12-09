# Data sources and licenses

Swapwick is AGPL-3.0-or-later. This note is a review of the data sources and libraries the site actually calls, what their terms allow, and what to change. It is not legal advice.

## Libraries

| Piece | License | Use here | Issue |
| --- | --- | --- | --- |
| This repository | AGPL-3.0-or-later | The site | Serving a modified copy over the network requires offering the corresponding source. The footer and Settings already link the GitHub repo. |
| lightweight-charts 5.3.0 | Apache-2.0 | Vendored chart | Compatible. Keep the attribution that is already in the footer and `THIRD_PARTY.md`. |
| fancy-canvas | MIT, bundled inside the standalone chart file | Not loaded separately | No extra notice required beyond `THIRD_PARTY.md`. |
| xumm 1.8.1 | MIT | Opens a Xaman sign request | Do not ship an API secret. See `docs/XAMAN-SETUP.md`. |

## Market data

| Source | What we use | Terms, in short | Recommendation |
| --- | --- | --- | --- |
| Kraken, Binance, Coinbase, Bitstamp public REST and Kraken’s public WebSocket | Candles, tickers, the XRP price strip | Public market-data endpoints. Each venue forbids reselling their feed as a data product. Showing prices inside a free chart is the ordinary use of those endpoints. | Keep calling them for display. Do not republish a raw dump. The XRP strip now prefers the Worker cache (`/quotes/xrp`) and falls back to the browser. |
| Yahoo Finance, through the Worker | Stocks, FX, futures, and the bond ETFs added in this batch | Yahoo’s terms restrict scraping and redistribution. The Worker is a proxy, which is the part most likely to conflict with those terms. | **Issue.** The product already depends on this proxy. Bond ETFs (TLT, IEF, SHY, BIL, HYG, LQD) use the same path, so they do not add a new vendor, but they do add more Yahoo traffic. Prefer a source with a written license if one is added later. Do not remove the proxy until a replacement exists, or the stock charts go dark. |
| US Treasury daily par yield curve | 2Y, 10Y, 30Y | Published by the US Treasury. US government works are in the public domain. | This is the right source for yields. The Worker caches the CSV for six hours. Redeploy the Worker or the chart says the route is missing. |
| GeckoTerminal | DEX pool candles on many chains | Free public API with rate limits. Their terms allow display with attribution; they do not allow resale of the dataset. | Keep the Worker cache. Do not bulk-export pools. |
| XRPL and Xahau public JSON-RPC | Books, AMM, account lookups | The networks publish these methods for public use. | Account lookups already go through `ledgerRpc`, which tries the official node and then the Worker cache. That is the rate-limit path. No private key is sent. |
| CoinGecko | Attribution in the footer; optional demo key on the Worker | Their brand terms require the attribution that is already in the footer. The demo key is a secret. | Keep the footer credit. Never commit `COINGECKO_DEMO_KEY`. |
| Finnhub | Today's daily bar for USA stocks and EU ADRs (`/api/stock-live`) | Free tier, display with attribution. The token is a secret. | Footer credits Finnhub. Set `FINNHUB_API_KEY` with `wrangler secret put`. Never commit it. If the secret is empty, the Worker uses Yahoo for that bar. |
| Stooq | GPW intraday and the latest daily bar; the history script tries Stooq first | Public CSV for display. Bulk redistribution is the sensitive part. | Footer credits Stooq. The Worker falls back to Yahoo `.WA` when Stooq does not return CSV. |
| Removed `public/data/stocks` | Old stock candles | Those files were Yahoo and Stooq history and are deleted from the site. | Do not put them back. |

## What was fixed in code

- Yields do not go through Yahoo.
- The XRP strip can be served from the Worker cache.
- The visit counter stores only an integer in Worker KV. It sets no cookie and keeps no per-browser id. The same IP is counted at most once every ten minutes, and that memory is inside the Worker, not the browser.
- Xaman’s API secret is not read, stored, or returned. Only the public API key is, and only so the official browser SDK can open a payload. See `docs/XAMAN-SETUP.md`.

## Still manual

- Redeploy the Worker so `/treasury/yields`, `/quotes/xrp`, and `/visits` exist.
- Stock, ETF, forex, and CEX chart sources have been removed from the app. Do not add Yahoo, Stooq, Finnhub, or a CEX REST client back into `src/sources/`.
