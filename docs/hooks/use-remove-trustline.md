# useRemoveTrustline

Removes a trustline for an issued asset from the connected account, freeing the XLM reserve it locks.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useRemoveTrustline } from "use-stellar"
```

## Basic usage

This example runs as-is inside an app already wrapped in `StellarProvider`, with a wallet already connected via `useWallet`.

```tsx
import { useRemoveTrustline } from "use-stellar"

function RemoveUSDC() {
  const { removeTrustline, loading, error, result } = useRemoveTrustline()

  const handleClick = async () => {
    await removeTrustline({
      asset: {
        code: "USDC",
        issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
      },
    })
  }

  return (
    <div>
      <button onClick={handleClick} disabled={loading}>
        {loading ? "Removing…" : "Remove USDC"}
      </button>
      {error && <p>Error: {error.message}</p>}
      {result && <p>Trustline removed. Hash: {result.hash}</p>}
    </div>
  )
}
```

## Parameters

`useRemoveTrustline` takes no parameters. Call the `removeTrustline` function it returns with a `RemoveTrustlineOptions` object.

### `RemoveTrustlineOptions`

| Field           | Type          | Required | Description                                                       |
| :-------------- | :------------ | :------- | :---------------------------------------------------------------- |
| `asset`         | `IssuedAsset` | Yes      | The asset whose trustline you remove. XLM has no trustline.       |
| `fee`           | `string`      | No       | Exact fee bid in stroops. Wins over `feeMultiplier`.              |
| `feeMultiplier` | `number`      | No       | Multiplies the network's base fee.                                |

## Return values

| Property          | Type                                                              | Description                                                                 |
| :---------------- | :---------------------------------------------------------------- | :-------------------------------------------------------------------------- |
| `removeTrustline` | `(options: RemoveTrustlineOptions) => Promise<TransactionResult>` | Reads the account, then signs and submits the removal. Throws on failure.   |
| `loading`         | `boolean`                                                         | `true` while the account is read or the transaction is signed or submitted. |
| `phase`           | `SubmissionPhase`                                                 | `"building"`, `"signing"`, `"submitting"`, `"confirming"` or `"idle"`.      |
| `error`           | `StellarError \| null`                                            | The error from the last call, or `null`.                                    |
| `result`          | `TransactionResult \| null`                                       | The last result. `status` is `"pending"` after a Horizon timeout.           |
| `reset`           | `() => void`                                                      | Clears `error`, `result` and `phase`.                                       |

## Examples

### Example 1 — remove an asset you no longer hold

```tsx
import { useRemoveTrustline } from "use-stellar"

function RemoveAsset() {
  const { removeTrustline, loading, result } = useRemoveTrustline()

  return (
    <div>
      <button
        disabled={loading}
        onClick={() =>
          removeTrustline({
            asset: {
              code: "USDC",
              issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
            },
          })
        }
      >
        Remove
      </button>
      {result && <p>Done: {result.hash}</p>}
    </div>
  )
}
```

### Example 2 — show the step the user is on

`phase` tells you whether the wallet is waiting for a signature.

```tsx
import { useRemoveTrustline } from "use-stellar"

function RemoveWithPhase() {
  const { removeTrustline, phase } = useRemoveTrustline()

  const asset = {
    code: "USDC",
    issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  }

  return (
    <div>
      <button onClick={() => removeTrustline({ asset })}>Remove USDC</button>
      {phase === "signing" && <p>Confirm in your wallet…</p>}
      {phase === "submitting" && <p>Sending to the network…</p>}
    </div>
  )
}
```

### Example 3 — handling errors and retrying

A trustline that still holds a balance, or that has open offers, is refused before the wallet opens. The message says which.

```tsx
import { useRemoveTrustline } from "use-stellar"

function RemoveWithErrors() {
  const { removeTrustline, loading, error, reset } = useRemoveTrustline()

  const asset = {
    code: "USDC",
    issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  }

  const handleClick = async () => {
    reset()
    try {
      await removeTrustline({ asset })
    } catch {
      // `error` holds the failure
    }
  }

  if (error?.code === "NO_TRUSTLINE") return <p>You do not hold this asset.</p>

  return (
    <div>
      <button onClick={handleClick} disabled={loading}>
        {error ? "Try again" : "Remove USDC"}
      </button>
      {error && <p>{error.message}</p>}
    </div>
  )
}
```

## TypeScript

```ts
import type { IssuedAsset, StellarError, SubmissionPhase, TransactionResult } from "use-stellar"

interface RemoveTrustlineOptions {
  asset: IssuedAsset
  fee?: string
  feeMultiplier?: number
}

interface UseRemoveTrustlineReturn {
  removeTrustline: (options: RemoveTrustlineOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                                    | Fix                                                                   |
| :------------------------ | :----------------------------------------------------------------------- | :-------------------------------------------------------------------- |
| `NO_TRUSTLINE`            | The account has no trustline for this asset. The wallet is not opened.   | Nothing to remove. Hide the button for assets the account lacks.      |
| `VALIDATION_ERROR`        | The account still holds the asset, or open offers buy or sell it.        | Send or sell the balance, or cancel the offers, then try again.       |
| `WALLET_NOT_CONNECTED`    | No wallet is connected.                                                  | Call `connect()` from `useWallet` first.                              |
| `WRONG_NETWORK`           | The wallet is on a different network than `StellarProvider`.            | Ask the user to switch networks, then call `refreshWalletNetwork()`.  |
| `NETWORK_ERROR`           | The device is offline. Nothing was signed.                               | Reconnect and try again.                                              |
| `WALLET_REQUEST_REJECTED` | The user declined in the wallet.                                         | Treat it as a cancellation.                                           |
| `TX_TIMEOUT`              | Horizon timed out. The removal may still succeed.                        | Poll `result.hash` with `useTransaction` before sending again.        |

## Notes

- A trustline is removed by setting its limit to `0`. Stellar refuses this while the account holds any of the asset, so the hook checks first.
- Open offers reserve part of a balance as liabilities. Selling and buying liabilities must both be zero.
- After a successful removal, the account's cached balances are refreshed.
- `removeTrustline()` throws in addition to setting `error`. Catch it, or rely on `error`.

## Related hooks

- [`useAddTrustline`](./use-add-trustline.md) — add a trustline.
- [`useBalance`](./use-balance.md) — check the balance before removing.
- [`useOffers`](./use-offers.md) — find and cancel open offers for the asset.
