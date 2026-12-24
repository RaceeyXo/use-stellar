# useAccountMerge

Closes the connected Stellar account and sends all of its XLM to another account.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useAccountMerge } from "use-stellar"
```

## Basic usage

Every Stellar account locks a small amount of XLM, the reserve. Merging is how a user gets it back when they leave a wallet: the account is deleted and every remaining lumen goes to the destination. **A merge cannot be undone.** Ask the user to confirm first.

```tsx
import { useAccountMerge } from "use-stellar"

export function CloseAccount() {
  const { merge, loading, error, closedAccount } = useAccountMerge()

  if (closedAccount) return <p>Account {closedAccount} is closed.</p>

  const close = async () => {
    if (!window.confirm("Close this account for good?")) return
    await merge({ destination: "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO" })
  }

  return (
    <div>
      <button onClick={() => void close().catch(() => undefined)} disabled={loading}>
        Close account and send my XLM
      </button>
      {error && <p>{error.message}</p>}
    </div>
  )
}
```

## Parameters

This hook takes no parameters. `merge(options)` takes:

| Option          | Type     | Required | Default | Description                                                               |
| --------------- | -------- | -------- | ------- | ------------------------------------------------------------------------- |
| `destination`   | `string` | Yes      | —       | An existing account, other than the connected one, that receives the XLM. |
| `fee`           | `string` | No       | —       | Fee in stroops. Wins over `feeMultiplier`.                                |
| `feeMultiplier` | `number` | No       | `10`    | Multiplier on the network's current base fee.                             |

## Return values

| Property        | Type                                                            | Description                                                                 |
| --------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `merge`         | `(options: AccountMergeOptions) => Promise<AccountMergeResult>` | Checks, signs and submits the merge.                                        |
| `loading`       | `boolean`                                                       | `true` while a merge is in flight.                                          |
| `error`         | `StellarError \| null`                                          | The last error, otherwise `null`.                                           |
| `result`        | `AccountMergeResult \| TransactionResult \| null`               | The last result. On a timeout, `{ hash, status: "pending" }`.               |
| `closedAccount` | `string \| null`                                                | The connected account the last merge closed. The wallet is still connected. |
| `phase`         | `SubmissionPhase`                                               | `"idle"`, `"building"`, `"signing"`, `"submitting"` or `"confirming"`.      |
| `reset`         | `() => void`                                                    | Clears `error`, `result`, `closedAccount` and `phase`.                      |

## Examples

### Example 1 — showing what blocks the merge

An account can only be merged once it holds nothing but XLM. Before asking for a signature, the hook checks for trustlines, open offers, data entries, signers other than the master key, and reserves it sponsors for other accounts. Every blocker is named in one `VALIDATION_ERROR`, and listed in `error.raw.blockers`.

```tsx
import { useAccountMerge, type AccountMergeBlocker } from "use-stellar"

function label(blocker: AccountMergeBlocker): string {
  switch (blocker.kind) {
    case "trustline":
      return typeof blocker.asset === "object"
        ? `Remove your ${blocker.asset.code} trustline`
        : "Leave your liquidity pool"
    case "offers":
      return `Cancel ${blocker.count} open offer(s)`
    case "data_entry":
      return `Delete the data entry "${blocker.name}"`
    case "signer":
      return `Remove the signer ${blocker.key}`
    case "sponsoring":
      return `Stop sponsoring ${blocker.count} entries`
  }
}

export function MergeChecklist() {
  const { merge, error } = useAccountMerge()
  const blockers = (error?.raw as { blockers?: AccountMergeBlocker[] } | undefined)?.blockers ?? []

  return (
    <div>
      <button
        onClick={() =>
          void merge({
            destination: "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO",
          }).catch(() => undefined)
        }
      >
        Close account
      </button>
      <ul>
        {blockers.map((blocker, i) => (
          <li key={i}>{label(blocker)}</li>
        ))}
      </ul>
    </div>
  )
}
```

### Example 2 — after the merge

The hook does not disconnect the wallet. The wallet still holds the key, but the account no longer exists, so balance and account hooks will report it as not found. Tell the user, then let them disconnect.

```tsx
import { useAccountMerge, useWallet } from "use-stellar"

export function AfterMerge() {
  const { disconnect } = useWallet()
  const { merge, closedAccount, reset } = useAccountMerge()

  if (closedAccount) {
    return (
      <div>
        <p>{closedAccount} was closed and its XLM was sent.</p>
        <button
          onClick={() => {
            reset()
            disconnect()
          }}
        >
          Disconnect wallet
        </button>
      </div>
    )
  }

  return (
    <button
      onClick={() =>
        void merge({ destination: "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO" })
      }
    >
      Close account
    </button>
  )
}
```

### Example 3 — handling errors

```tsx
import { StellarError, useAccountMerge } from "use-stellar"

export function SafeMerge() {
  const { merge, error, phase } = useAccountMerge()

  const run = async () => {
    try {
      await merge({ destination: "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO" })
    } catch (err) {
      if (err instanceof StellarError && err.code === "TX_TIMEOUT") {
        console.log("Still pending. Look it up with useTransaction:", err.hash)
      }
    }
  }

  return (
    <div>
      <button onClick={() => void run()}>
        {phase === "signing" ? "Check your wallet..." : "Close account"}
      </button>
      {error?.code === "DESTINATION_NOT_FOUND" && <p>That destination does not exist yet.</p>}
    </div>
  )
}
```

## TypeScript

```ts
interface UseAccountMergeReturn {
  merge: (options: AccountMergeOptions) => Promise<AccountMergeResult>
  loading: boolean
  error: StellarError | null
  result: AccountMergeResult | TransactionResult | null
  closedAccount: string | null
  phase: SubmissionPhase
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                                                          | Fix                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `VALIDATION_ERROR`        | Something blocks the merge, the destination is invalid, or it is the connected account itself. | Read `error.message`. Blockers are in `error.raw.blockers`.      |
| `DESTINATION_NOT_FOUND`   | The destination account does not exist.                                                        | Merge into a funded account. On testnet, fund it with Friendbot. |
| `WALLET_NOT_CONNECTED`    | No wallet is connected.                                                                        | Call `connect()` from `useWallet` first.                         |
| `WRONG_NETWORK`           | The wallet is on another network than the app.                                                 | Switch the wallet to testnet.                                    |
| `NETWORK_ERROR`           | The device is offline. Nothing was signed.                                                     | Try again once you are back online.                              |
| `WALLET_REQUEST_REJECTED` | The user declined to sign.                                                                     | Nothing happened. Let them try again.                            |
| `TX_TIMEOUT`              | Horizon did not answer in time. The merge may still land.                                      | Look up `error.hash` with `useTransaction` before retrying.      |

## Notes

- Every check runs before the wallet is asked to sign, so a refused merge never reaches the network.
- Cached account data for both accounts is refreshed after a successful merge.
- `getAccountMergeBlockers` and `accountMerge` are exported from `use-stellar/core` and have no React dependency.

## Related hooks

- [`useWallet`](./use-wallet.md) — disconnect the wallet after the merge.
- [`useAccountExists`](./use-account-exists.md) — check that the destination is funded.
