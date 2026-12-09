# Xaman review notes

Swapwick does not build `SetRegularKey` or `SignerListSet`.

## Transaction types the app can submit

| Type | When |
| --- | --- |
| `Payment` | Swapwick fee, and the referrer's 25% share of that fee |
| `OfferCreate` | Market and limit swaps |
| `TrustSet` | One-tap trust line before a swap |
| `AMMDeposit` | Add liquidity. Swapwick fee is 10 bps |
| `AMMWithdraw` | Remove liquidity. No Swapwick fee |
| `Batch` (XLS-56) | XRPL only. The swap or deposit and the fee payments are one all-or-nothing batch |

Xahau has no Batch. A filled market swap there asks for the fee in a second signature.

## Fees and revenue

- Market swap: 20 bps, 15 bps from 10,000 XRP notional, 10 bps from 100,000 XRP notional.
- Limit order: 0.
- AMM deposit: 10 bps. AMM withdraw: 0.
- Referral: 25% of the Swapwick fee, paid in the same Batch. The other 75% goes to `rEo9s1W4u1R5STTB287JxhxffSxDftVkPJ`.
- Network fee shown before signing is about 0.000012 XRP. Xaman may change the ledger fee.

## xApp behavior

- `xAppToken` signs the account in. There is no Connect button and no QR.
- The user taps Sign before `openSignRequest`. The app does not poll the payload.
- Close sends `xapp.close()` or `{command:'close'}`.
- Links that leave this host use `openBrowser`.
