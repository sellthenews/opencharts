# Xaman setup

Swapwick never sees a user’s seed or secret numbers. Signing happens in the Xaman app. The only server credential is the **public API key** of an Xaman app you create. The API **secret** must not be put in this repo, in the client, or in `XAMAN_API_KEY`.

The browser SDK needs that public key. The Worker reads it from the secret `XAMAN_API_KEY` and returns it only if it is a UUID. Anything else, including a value that looks like a secret, is answered as “not configured”. The key is not written to logs.

## What you do once

1. Create an app in the [Xaman developer console](https://apps.xumm.dev/).
2. Copy the **API Key** (the public client id). Leave the API Secret in the console.
3. From `worker/`, after `npx wrangler login`:

```bash
npx wrangler secret put XAMAN_API_KEY
npx wrangler deploy
```

4. Do not set `VITE_XAMAN_API_KEY` in a committed env file. The site will ask the Worker at `/xaman/config`.

Until step 3 is done, the Connect Xaman button stays disabled and its tooltip says sign-in is not set up yet.

## What the code will not do

- It will not accept or store the API secret.
- It will not put the key in git.
- It does not ask the user for a wallet password. Xaman does that on their side.
