# Register Swapwick as a Xaman xApp

Swapwick already detects the Xaman webview. The public app URL is:

`https://swapwick.com/?xapp=1`

Xaman appends `xAppToken` when it opens that URL. A browser with `?xapp=1`, a `xAppToken` query, or a `xumm/xapp` user agent uses the same layout.

The page uses the Xumm SDK already shipped at `public/vendor/xumm-1.8.1.min.js` (MIT). It does not load `xumm-xapp-sdk` separately. Signing inside the webview calls `xapp.openSignRequest`. XRPScan links call `xapp.openBrowser`.

## Console fields

Open the [Xaman Developer Console](https://apps.xumm.dev) with the same Xumm application that provides `VITE_XAMAN_API_KEY` (a public API key only; never the API secret).

| Field | Value |
| --- | --- |
| App name | Swapwick |
| Description | Full-screen XRPL / Xahau chart, DEX, and watch-wallet PnL. |
| Icon | `public/icons/icon-512.png` (512×512 PNG of the cyan S on black). Upload that file. |
| xApp URL | `https://swapwick.com/?xapp=1` |
| Origin / allowed URL | `https://swapwick.com` |
| Permissions | Sign requests created by this app. Read the opening account from the one-time token. No secret keys, no destination tag required. |
| Networks | XRPL mainnet. Xahau stays available in the chart but Batch fees are XRPL-only. |

Save, then open the xApp from Xaman on a phone. The account should fill Watch Wallet without a Connect button. Chart, Markets, Swap, and PnL sit on the bottom tab bar.

## Review checklist

- Launch URL is `https://swapwick.com/?xapp=1` and the icon is the 512 PNG.
- The Connect wallet control and the site footer are hidden. The page is dark (`#0e1116` / `#131722`).
- Swap signs in the Xaman sheet, not a QR code.
- A market swap that reaches `tesSUCCESS` is one Batch transaction (offer plus fee, all or nothing) when the connected wallet is Xaman. Declining that sheet sends neither.
- An XRPScan link opens with Xaman's in-app browser.
- The API key in the console matches the key the site already uses. An empty key leaves signing disabled.

## CSP

No new script host. The SDK stays on this origin (`script-src 'self'`).

`connect-src` already needs the Xaman hosts the SDK uses to exchange the one-time token and to create payloads:

- `https://xumm.app`
- `https://*.xumm.app`
- `wss://xumm.app`
- `wss://*.xumm.app`

`openSignRequest` and `openBrowser` are messages to the Xaman webview, not page network calls. They do not need extra `frame-src`.

If the Cloudflare header rule is tighter than the list above, add those four Xaman entries. Do not add WalletConnect hosts unless `WALLETCONNECT_ENABLED` is turned on later.
