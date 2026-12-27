# useSetOptions

Changes the connected account's signers, thresholds, master key weight and home domain.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useSetOptions } from "use-stellar"
```

## Basic usage

This example runs as-is inside an app already wrapped in `StellarProvider`, with a wallet already connected via `useWallet`. It sets the account's home domain.

```tsx
import { useSetOptions } from "use-stellar"

function SetHomeDomain() {
  const { setOptions, loading, error, result } = useSetOptions()

  return (
    <div>
      <button onClick={() => setOptions({ homeDomain: "example.com" })} disabled={loading}>
        {loading ? "Submitting…" : "Set home domain"}
      </button>
      {error && <p>Error: {error.message}</p>}
      {result && <p>Done. Hash: {result.hash}</p>}
    </div>
  )
}
```

## Parameters

`useSetOptions` takes no parameters. Call the `setOptions` function it returns with a `SetOptionsOptions` object. Pass any mix of the fields below.

| Field           | Type                                               | Required | Default | Description                                                                                                                                                  |
| --------------- | -------------------------------------------------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `signers`       | `{ key: string; weight: number }[]`                | No       | —       | Signers to add, update or remove. `key` is a `G...` public key, a `T...` pre-authorized transaction or an `X...` hash. A `weight` of `0` removes the signer. |
| `masterWeight`  | `number`                                           | No       | —       | The weight of the account's own key, 0–255. `0` disables it.                                                                                                 |
| `thresholds`    | `{ low?: number; medium?: number; high?: number }` | No       | —       | The weight each kind of operation needs, 0–255.                                                                                                              |
| `homeDomain`    | `string`                                           | No       | —       | Up to 32 bytes. An empty string clears it.                                                                                                                   |
| `allowLockout`  | `boolean`                                          | No       | `false` | Submits a change that locks the account. Read [Lockout](#lockout) first.                                                                                     |
| `fee`           | `string`                                           | No       | —       | Exact fee per operation, in stroops.                                                                                                                         |
| `feeMultiplier` | `number`                                           | No       | `10`    | Multiplier applied to the network's base fee.                                                                                                                |

## Return values

| Property     | Type                                                                 | Description                                                                                |
| ------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `setOptions` | `(options: SetOptionsOptions) => Promise<TransactionResult \| null>` | Builds, signs and submits the change. Resolves `null` on failure, which also sets `error`. |
| `loading`    | `boolean`                                                            | `true` from building until Horizon answers.                                                |
| `phase`      | `SubmissionPhase`                                                    | `"building"`, `"signing"`, `"submitting"`, `"confirming"`, or `"idle"`.                    |
| `error`      | `StellarError \| null`                                               | The error from the latest call, or `null`.                                                 |
| `result`     | `TransactionResult \| null`                                          | The latest result. On a 504 it holds the hash with `status: "pending"`.                    |
| `reset`      | `() => void`                                                         | Clears `error`, `result` and `phase`.                                                      |

## Weights and thresholds

Every key that can sign for an account has a **weight** from 0 to 255. The account's own key is the **master key**. Its weight starts at 1.

Every operation needs the signatures on a transaction to add up to a **threshold**:

- **low**: a few operations, such as bumping the sequence number.
- **medium**: most operations, such as payments and offers.
- **high**: changing signers and thresholds with `setOptions`.

A new account has a master weight of 1 and all thresholds at 0, so the master key alone can do everything.

Say you want a 2-of-3 account: no payment without two of three keys.

| Key        | Weight |
| ---------- | ------ |
| Master key | 1      |
| Cosigner A | 1      |
| Cosigner B | 1      |

| Threshold | Value | Meaning                                   |
| --------- | ----- | ----------------------------------------- |
| low       | 1     | Any one key can bump the sequence number. |
| medium    | 2     | Two keys must sign a payment.             |
| high      | 2     | Two keys must sign a change of signers.   |

Total weight is 3, which reaches the high threshold of 2, so the account can still change its signers.

## Lockout

If the keys that are left cannot add up to the high threshold, no one can ever change the account's signers again. The funds in it can be stuck forever. Nothing can undo this.

`setOptions` reads the account's current signers, works out what the change would leave, and refuses it **before the wallet opens** when the master key and `G...` signers together cannot reach the high threshold. Pre-authorized transaction and hash signers are not counted: one is used up when it signs, the other signs for whoever learns the secret.

Pass `allowLockout: true` only when locking the account is the goal, for example to make an issuing account's supply fixed for good.

## Examples

### Example 1 — make a 2-of-3 account

All changes go into one transaction, so the account is never left half configured.

```tsx
import { useSetOptions } from "use-stellar"

const COSIGNER_A = "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS"
const COSIGNER_B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

function MakeMultisig() {
  const { setOptions, loading, result } = useSetOptions()

  const handleClick = () =>
    setOptions({
      signers: [
        { key: COSIGNER_A, weight: 1 },
        { key: COSIGNER_B, weight: 1 },
      ],
      masterWeight: 1,
      thresholds: { low: 1, medium: 2, high: 2 },
    })

  return (
    <div>
      <button onClick={handleClick} disabled={loading}>
        Require two of three keys
      </button>
      {result && <p>Done. Hash: {result.hash}</p>}
    </div>
  )
}
```

### Example 2 — remove a signer

A weight of `0` removes the signer.

```tsx
import { useSetOptions } from "use-stellar"

function RemoveSigner({ signer }: { signer: string }) {
  const { setOptions, loading } = useSetOptions()

  return (
    <button
      onClick={() => setOptions({ signers: [{ key: signer, weight: 0 }] })}
      disabled={loading}
    >
      Remove signer
    </button>
  )
}
```

### Example 3 — handling a refused lockout and other errors

```tsx
import { useSetOptions } from "use-stellar"

function DisableMasterKey() {
  const { setOptions, error, reset } = useSetOptions()

  if (error?.code === "VALIDATION_ERROR") {
    return (
      <div>
        <p>{error.message}</p>
        <button onClick={reset}>Back</button>
      </div>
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

  return <button onClick={() => setOptions({ masterWeight: 0 })}>Disable master key</button>
}
```

## TypeScript

```ts
interface SignerChange {
  key: string
  weight: number
}

interface SetOptionsOptions {
  signers?: SignerChange[]
  masterWeight?: number
  thresholds?: { low?: number; medium?: number; high?: number }
  homeDomain?: string
  allowLockout?: boolean
  fee?: string
  feeMultiplier?: number
}

interface UseSetOptionsReturn {
  setOptions: (options: SetOptionsOptions) => Promise<TransactionResult | null>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                                                                                                                                 | Fix                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`        | The change would lock the account, a weight is outside 0–255, the home domain is over 32 bytes, a signer is repeated or is the account itself, or nothing was passed. | Read `error.message`. Change the master key with `masterWeight`, not `signers`. |
| `WALLET_NOT_CONNECTED`    | `setOptions()` ran before a wallet was connected.                                                                                                                     | Call `connect()` from `useWallet` first.                                        |
| `WRONG_NETWORK`           | The wallet is on another network than `StellarProvider`.                                                                                                              | Ask the user to switch the wallet to testnet.                                   |
| `NETWORK_ERROR`           | The device is offline, or Horizon cannot be reached.                                                                                                                  | Check the connection and try again.                                             |
| `WALLET_REQUEST_REJECTED` | The user declined in the wallet.                                                                                                                                      | Treat it as a cancellation.                                                     |
| `SIGNING_FAILED`          | The signatures did not reach the threshold the change needs (`tx_bad_auth`).                                                                                          | On a multisig account, collect the other signatures before submitting.          |
| `TX_TIMEOUT`              | Horizon answered 504. The change may still land.                                                                                                                      | Poll `result.hash` with `useTransaction` before trying again.                   |

## Notes

- Changing signers, thresholds or the master weight needs the **high** threshold. Setting only the home domain needs **medium**.
- Each signer is one more subentry and raises the account's minimum XLM balance by 0.5 XLM.
- After success, every mounted `useAccount` refetches, so its `signers` and `thresholds` show the change.

## Related hooks

- [`useAccount`](./use-account.md) — read the account's current signers and thresholds.
- [`useTransaction`](./use-transaction.md) — poll a hash after a 504.
