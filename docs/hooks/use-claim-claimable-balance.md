# useClaimClaimableBalance

Claims one or more pending claimable balances into the connected account, in one transaction.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useClaimClaimableBalance } from "use-stellar"
```

## Basic usage

This example runs as-is inside an app already wrapped in `StellarProvider`, with a wallet already connected via `useWallet`. It lists the balances waiting for the account, each with a Claim button.

```tsx
import { useClaimableBalance, useClaimClaimableBalance } from "use-stellar"

function PendingFunds() {
  const { balances } = useClaimableBalance()
  const { claim, loading, error } = useClaimClaimableBalance()

  return (
    <div>
      {balances.map(balance => (
        <p key={balance.id}>
          {balance.amount} {balance.asset.split(":")[0]}{" "}
          <button onClick={() => claim({ balanceId: balance.id })} disabled={loading}>
            Claim
          </button>
        </p>
      ))}
      {error && <p>Error: {error.message}</p>}
    </div>
  )
}
```

## Parameters

`useClaimClaimableBalance` takes no parameters. Call the `claim` function it returns with a `ClaimClaimableBalanceOptions` object.

| Field           | Type                 | Required | Default | Description                                                                               |
| --------------- | -------------------- | -------- | ------- | ----------------------------------------------------------------------------------------- |
| `balanceId`     | `string \| string[]` | Yes      | —       | One balance id, or up to 100. Use the `id` from `useClaimableBalance`: 72 hex characters. |
| `fee`           | `string`             | No       | —       | Exact fee per operation, in stroops.                                                      |
| `feeMultiplier` | `number`             | No       | `10`    | Multiplier applied to the network's base fee.                                             |

## Return values

| Property  | Type                                                                            | Description                                                                               |
| --------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `claim`   | `(options: ClaimClaimableBalanceOptions) => Promise<TransactionResult \| null>` | Builds, signs and submits the claim. Resolves `null` on failure, which also sets `error`. |
| `loading` | `boolean`                                                                       | `true` from building until Horizon answers.                                               |
| `phase`   | `SubmissionPhase`                                                               | `"building"`, `"signing"`, `"submitting"`, `"confirming"`, or `"idle"`.                   |
| `error`   | `StellarError \| null`                                                          | The error from the latest call, or `null`.                                                |
| `result`  | `TransactionResult \| null`                                                     | The latest result. On a 504 it holds the hash with `status: "pending"`.                   |
| `reset`   | `() => void`                                                                    | Clears `error`, `result` and `phase`.                                                     |

## Examples

### Example 1 — claim one balance

```tsx
import { useClaimClaimableBalance } from "use-stellar"

function ClaimOne({ balanceId }: { balanceId: string }) {
  const { claim, loading, result } = useClaimClaimableBalance()

  return (
    <div>
      <button onClick={() => claim({ balanceId })} disabled={loading}>
        {loading ? "Claiming…" : "Claim"}
      </button>
      {result && <p>Claimed. Hash: {result.hash}</p>}
    </div>
  )
}
```

### Example 2 — claim everything on the page at once

A list is claimed in one transaction, so the user signs once.

```tsx
import { isClaimable, useClaimableBalance, useClaimClaimableBalance, useWallet } from "use-stellar"

function ClaimAll() {
  const { address } = useWallet()
  const { balances } = useClaimableBalance({ limit: 100 })
  const { claim, loading } = useClaimClaimableBalance()

  const ready = balances.filter(balance => address && isClaimable(balance, address))

  return (
    <button
      onClick={() => claim({ balanceId: ready.map(balance => balance.id) })}
      disabled={loading || ready.length === 0}
    >
      Claim {ready.length} balances
    </button>
  )
}
```

### Example 3 — handling a missing trustline and other errors

```tsx
import { useAddTrustline, useClaimClaimableBalance } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" }

function ClaimUsdc({ balanceId }: { balanceId: string }) {
  const { claim, error, reset } = useClaimClaimableBalance()
  const { addTrustline } = useAddTrustline()

  if (error?.code === "NO_TRUSTLINE") {
    return (
      <button
        onClick={async () => {
          await addTrustline({ asset: USDC })
          reset()
          await claim({ balanceId })
        }}
      >
        Trust USDC, then claim
      </button>
    )
  }

  if (error) {
    return (
      <div>
        <p>Something went wrong: {error.message}</p>
        <button onClick={reset}>Try again</button>
      </div>
    )
  }

  return <button onClick={() => claim({ balanceId })}>Claim USDC</button>
}
```

## TypeScript

```ts
interface ClaimClaimableBalanceOptions {
  balanceId: string | string[]
  fee?: string
  feeMultiplier?: number
}

interface UseClaimClaimableBalanceReturn {
  claim: (options: ClaimClaimableBalanceOptions) => Promise<TransactionResult | null>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                                                                 | Fix                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `NO_TRUSTLINE`            | A balance holds an issued asset the account does not trust. Checked before the wallet opens.          | Add a trustline with `useAddTrustline`, then claim again.         |
| `VALIDATION_ERROR`        | No id, more than 100 ids, a repeated id, or an id that is not 72 hex characters.                      | Pass ids from `useClaimableBalance`, at most 100 at a time.       |
| `NOT_FOUND`               | A balance does not exist, or was already claimed.                                                     | Refetch `useClaimableBalance`.                                    |
| `WALLET_NOT_CONNECTED`    | `claim()` ran before a wallet was connected.                                                          | Call `connect()` from `useWallet` first.                          |
| `WRONG_NETWORK`           | The wallet is on another network than `StellarProvider`.                                              | Ask the user to switch the wallet to testnet.                     |
| `NETWORK_ERROR`           | The device is offline, or Horizon cannot be reached.                                                  | Check the connection and try again.                               |
| `WALLET_REQUEST_REJECTED` | The user declined in the wallet.                                                                      | Treat it as a cancellation.                                       |
| `TRANSACTION_FAILED`      | The network refused the claim, for example because its time condition has passed (`op_cannot_claim`). | Check `isClaimable(balance, address)` before offering the button. |
| `TX_TIMEOUT`              | Horizon answered 504. The claim may still land.                                                       | Poll `result.hash` with `useTransaction` before trying again.     |

## Notes

- One transaction holds at most 100 operations, so at most 100 balances. If one claim fails, none of them happen.
- After success, the account and its claimable balances refetch in every mounted hook. The sponsor of each balance gets its reserve back, so its account refetches too.
- An account never needs a trustline to claim XLM, or to claim an asset it issued.

## Related hooks

- [`useClaimableBalance`](./use-claimable-balance.md) — list the balances an account can claim.
- [`useAddTrustline`](./use-add-trustline.md) — trust an asset before claiming it.
- [`useTransaction`](./use-transaction.md) — poll a hash after a 504.
