# Swapwick edge quotes

This Worker serves the default XRPL and Xahau book, a short token list, and the first prices. Cloudflare caches each ledger for 20 seconds. The app uses it when `VITE_EDGE_QUOTE` (or `localStorage` key `opencharts:edge-quote`) is set. If the Worker does not answer, the app keeps calling the ledger directly.

## What I need from you

- Cloudflare account id (or a `wrangler login` on that account)
- Worker name, if `swapwick-edge` is not the one you want
- Route, for example `https://swapwick.com/edge/*` or `https://swapwick-edge.<account>.workers.dev`
- After the route exists, set `VITE_EDGE_QUOTE` to the prefix the app joins with `/v1/market`, with no trailing slash. Two shapes work:
  - Same-origin path (no CSP change): route `swapwick.com/edge/*`, and `VITE_EDGE_QUOTE=https://swapwick.com/edge`. The page calls `https://swapwick.com/edge/v1/market?ledger=xrpl` and `?ledger=xahau`.
  - A `workers.dev` host: `VITE_EDGE_QUOTE=https://swapwick-edge.<account>.workers.dev`. That host is not in `connect-src` today. Add it in `worker/security.ts` or the browser will block the request and the app will keep using the ledger.

Deploy from this folder:

```
npx wrangler deploy
```

Then set the route in the Cloudflare dashboard, or add a `routes` entry here and deploy again. The app does not need a look change. Until `VITE_EDGE_QUOTE` is set, nothing calls this Worker.
