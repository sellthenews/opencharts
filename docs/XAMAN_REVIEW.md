# Xaman review notes

Swapwick does not build `SetRegularKey` or `SignerListSet`.

## Transaction types the app can submit

| Type | When |
| --- | --- |
| `OfferCreate` | Market and limit swaps, one signature |
| `TrustSet` | One-tap trust line before a swap |
| `AMMDeposit` | Add liquidity |
| `AMMWithdraw` | Remove liquidity |
| `OfferCancel` | Cancel an open offer |

Each action is one signature. Swapwick does not add its own charge. Xaman shows its own service fee on the sign screen.

## xApp behavior

- `xAppToken` signs the account in when `accountaccess` is `FULL`. There is no Connect button and no QR.
- The user taps Sign before `openSignRequest`. The app does not poll the payload.
- Close sends `xapp.close()` or `{command:'close'}`.
- Links that leave this host use `openBrowser`. Support opens https://x.com/swapwick. Privacy and Terms stay on this site.
