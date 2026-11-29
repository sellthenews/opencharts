# 321 Crypto indicators

321 Crypto is the public YouTube channel [youtube.com/c/321crypto](https://www.youtube.com/c/321crypto) and the X account [@321Crypto](https://x.com/321Crypto). This note records what Swapwick could verify, and what it could not.

## What is in the app

| Indicator | Settings | Why |
| --- | --- | --- |
| 321 Crypto RSI | RSI length 14, divergences on, levels 70 / 30 | Public episodes describe RSI trendlines and a three-point divergence on the daily chart. Length 14 and levels 70 / 30 are the usual RSI defaults. The videos that were checked do not state a different length. |

Search for `321` in the indicator window to add it. It is a normal RSI with divergences turned on, not a private script.

## What was not verified

No public settings card, TradingView script, or episode description was found that lists his moving-average lengths, MACD, or other indicator parameters. Those were not added under his name.

Episodes that were checked also discuss gold, oil, and USD/PLN as charts, not as indicator settings. Those symbols were already in the stock list (`GC=F`, `CL=F`, `USDPLN=X`).

If he publishes a settings list, add one row to `INDICATOR_PRESETS` in `src/indicators/types.ts`.
