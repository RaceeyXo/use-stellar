# useSorobanRestore

Restores archived contract data, so a contract call that failed because of it can run again.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useSorobanRestore } from "use-stellar"
```

## Basic usage

Contract data on Stellar has a limited lifetime. When it runs out, the network archives the data. It is not lost, but a call that needs it fails until someone restores it.

`useSorobanWrite` reports this as `RESTORE_PREAMBLE_REQUIRED`. Pass that error to `restore()`, then call `invoke()` again:

```tsx
import { useSorobanRestore, useSorobanWrite } from "use-stellar"
import { xdr } from "@stellar/stellar-sdk"

function Increment({ contractId }: { contractId: string }) {
  const { invoke, loading, error, result } = useSorobanWrite<number>()
  const { restore, loading: restoring, error: restoreError } = useSorobanRestore()

  const increment = () => invoke({ contractId, method: "increment", args: [xdr.ScVal.scvU32(1)] })

  async function restoreAndRetry() {
    if (!error) return
    try {
      await restore(error) // first signature: pays to restore the data
      await increment() // second signature: the original call
    } catch {
      // `restoreError` or `error` holds the StellarError; both are shown below.
    }
  }

  if (error?.code === "RESTORE_PREAMBLE_REQUIRED") {
    return (
      <div>
        <p>This contract's data is archived. Restoring it needs a signature and a fee.</p>
        <button onClick={restoreAndRetry} disabled={restoring}>
          {restoring ? "Restoring..." : "Restore and try again"}
        </button>
        {restoreError && <p>Error: {restoreError.message}</p>}
      </div>
    )
  }

  return (
    <div>
      <button onClick={() => increment().catch(() => undefined)} disabled={loading}>
        Increment
      </button>
      {error && <p>Error: {error.message}</p>}
      {result && <p>New count: {result.result}</p>}
    </div>
  )
}
```

The hook never restores by itself. A restore is a separate transaction with its own signature and fee, so ask the user first.

## Parameters

This hook takes no parameters. `restore(error, options?)` takes:

| Parameter         | Type           | Required | Default | Description                                                                                  |
| ----------------- | -------------- | -------- | ------- | -------------------------------------------------------------------------------------------- |
| `error`           | `StellarError` | Yes      | —       | The `RESTORE_PREAMBLE_REQUIRED` error from `invoke()`. Its `raw` field says what to restore. |
| `options.fee`     | `string`       | No       | `"100"` | Inclusion fee in stroops. The resource fee from the simulation is added on top.              |
| `options.timeout` | `number`       | No       | `30000` | How long, in milliseconds, to poll for the result before `TX_TIMEOUT`.                       |

## Return values

| Property  | Type                                                                                   | Description                                                  |
| --------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `restore` | `(error: StellarError, options?: SorobanRestoreOptions) => Promise<TransactionResult>` | Restores the data. Rejects with a `StellarError` on failure. |
| `loading` | `boolean`                                                                              | `true` from the call until it settles.                       |
| `phase`   | `SubmissionPhase`                                                                      | Which step the restore is on.                                |
| `error`   | `StellarError \| null`                                                                 | The last failure, otherwise `null`.                          |
| `result`  | `TransactionResult \| null`                                                            | The last result. `status: "pending"` after `TX_TIMEOUT`.     |
| `reset`   | `() => void`                                                                           | Clears `loading`, `error`, `result` and `phase`.             |

## Examples

### Example 1 — a higher fee and a longer timeout

```tsx
import { useSorobanRestore, type StellarError } from "use-stellar"

function RestoreButton({ cause }: { cause: StellarError }) {
  const { restore, phase } = useSorobanRestore()

  return (
    <button
      disabled={phase !== "idle"}
      onClick={() => restore(cause, { fee: "10000", timeout: 60000 }).catch(() => undefined)}
    >
      {phase === "signing" ? "Check your wallet…" : "Restore"}
    </button>
  )
}
```

### Example 2 — handling errors

```tsx
import { StellarError, useSorobanRestore } from "use-stellar"

function SafeRestore({ cause }: { cause: StellarError }) {
  const { restore, error } = useSorobanRestore()

  async function run() {
    try {
      await restore(cause)
    } catch (err) {
      if (!(err instanceof StellarError)) throw err
      if (err.code === "TX_TIMEOUT") console.warn("still pending", err.hash)
    }
  }

  return (
    <div>
      <button onClick={run}>Restore</button>
      {error && <p>{error.message}</p>}
    </div>
  )
}
```

## TypeScript

```ts
import type { StellarError, SubmissionPhase, TransactionResult } from "use-stellar"

interface SorobanRestoreOptions {
  fee?: string
  timeout?: number
}

interface UseSorobanRestoreReturn {
  restore: (error: StellarError, options?: SorobanRestoreOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                          | Fix                                                                 |
| ------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------- |
| `VALIDATION_ERROR`        | The error is not `RESTORE_PREAMBLE_REQUIRED`, or has no `raw`. | Pass the error from `invoke()` itself, not a copy of its message.   |
| `VALIDATION_ERROR`        | `fee` is not a positive whole number of stroops.               | Pass a string such as `"10000"`.                                    |
| `WALLET_NOT_CONNECTED`    | No wallet is connected.                                        | Call `connect()` from `useWallet` first.                            |
| `WRONG_NETWORK`           | The wallet is on a different network than the provider.        | Switch the wallet to testnet.                                       |
| `NETWORK_ERROR`           | The device is offline, or the network could not be reached.    | Reconnect and try again.                                            |
| `WALLET_REQUEST_REJECTED` | The user declined in the wallet.                               | Nothing was sent. Let the user try again.                           |
| `TRANSACTION_FAILED`      | The restore was rejected, or failed in the ledger.             | Call `invoke()` again to get a fresh error, then restore from that. |
| `TX_TIMEOUT`              | Polling stopped. The restore may still land.                   | Check `error.hash` before you restore again.                        |

## Notes

- Restore soon after the failed call. The fee and the list of data come from that call's simulation.
- Any funded account can pay for a restore. It does not have to own the data.

## Related hooks

- [`useSorobanWrite`](./use-soroban-write.md) — makes the contract call and reports archived data.
- [`useWallet`](./use-wallet.md) — connects the wallet that signs and pays.
