# useManageData

Writes and removes small key/value entries stored on the connected Stellar account.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useManageData } from "use-stellar"
```

## Basic usage

A Stellar account can store data entries: short names with short values. Apps use them for things like a "memo required" flag ([SEP-29](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0029.md)) or a link to a profile. You read them with `useAccount`, and you write them with this hook.

```tsx
import { useAccount, useManageData } from "use-stellar"

function ProfileLink() {
  const { account } = useAccount()
  const { setData, removeData, loading, error } = useManageData()

  return (
    <div>
      <p>Profile: {account?.data?.["profile"] ?? "not set"}</p>
      <button disabled={loading} onClick={() => setData("profile", "https://example.com/me")}>
        Save
      </button>
      <button disabled={loading} onClick={() => removeData("profile")}>
        Remove
      </button>
      {error && <p>Error: {error.message}</p>}
    </div>
  )
}
```

## Parameters

This hook takes no parameters.

`setData(name, value, fee?)` and `removeData(name, fee?)` take:

| Parameter | Type         | Required            | Default | Description                                                     |
| --------- | ------------ | ------------------- | ------- | --------------------------------------------------------------- |
| `name`    | `string`     | Yes                 | —       | The entry's name. At most 64 bytes.                             |
| `value`   | `string`     | Yes, for `setData`  | —       | The entry's value as UTF-8 text. At most 64 bytes, not empty.   |
| `fee`     | `FeeOptions` | No                  | —       | `{ fee }` or `{ feeMultiplier }`, the same as every write hook. |

The limits count **bytes**, not characters. `"€"` is one character but three bytes, so a value of 22 euro signs (66 bytes) is refused.

## Return values

| Property     | Type                                                                   | Description                                                  |
| ------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------ |
| `setData`    | `(name: string, value: string, fee?: FeeOptions) => Promise<TransactionResult>` | Creates or updates an entry. Throws on failure.     |
| `removeData` | `(name: string, fee?: FeeOptions) => Promise<TransactionResult>`       | Deletes an entry. Throws on failure.                         |
| `loading`    | `boolean`                                                              | `true` while a write is in flight.                           |
| `phase`      | `SubmissionPhase`                                                      | Which step the write is on.                                  |
| `error`      | `StellarError \| null`                                                 | The last failure, otherwise `null`.                          |
| `result`     | `TransactionResult \| null`                                            | The last result. `status: "pending"` after a 504.            |
| `reset`      | `() => void`                                                           | Clears `error`, `result` and `phase`.                        |

### Reading entries

`useAccount().account.data` holds every entry as a `Record<string, string>`, or `undefined` when the account has none. Horizon stores values as base64; the library decodes them to UTF-8 text for you. `useBalance` shares the same cached account, so both hooks see the same entries.

## Examples

### Example 1 — set a value

```tsx
import { useManageData } from "use-stellar"

function SaveNickname({ nickname }: { nickname: string }) {
  const { setData, loading } = useManageData()

  return (
    <button disabled={loading} onClick={() => setData("nickname", nickname)}>
      Save nickname
    </button>
  )
}
```

### Example 2 — mark an account as memo-required (SEP-29)

```tsx
import { useAccount, useManageData } from "use-stellar"

function MemoRequiredToggle() {
  const { account } = useAccount()
  const { setData, removeData } = useManageData()
  const required = account?.data?.["config.memo_required"] === "1"

  return (
    <label>
      <input
        type="checkbox"
        checked={required}
        onChange={() =>
          required ? removeData("config.memo_required") : setData("config.memo_required", "1")
        }
      />
      Require a memo on incoming payments
    </label>
  )
}
```

### Example 3 — handling errors

```tsx
import { useManageData, StellarError } from "use-stellar"

function SafeSave({ value }: { value: string }) {
  const { setData, error } = useManageData()

  async function save() {
    try {
      await setData("note", value)
    } catch (err) {
      if (!(err instanceof StellarError)) throw err
      if (err.code === "TX_TIMEOUT") console.warn("pending", err.hash)
    }
  }

  return (
    <div>
      <button onClick={save}>Save</button>
      {error?.code === "VALIDATION_ERROR" && <p>{error.message}</p>}
    </div>
  )
}
```

## TypeScript

```ts no-check
interface UseManageDataReturn {
  setData: (name: string, value: string, fee?: FeeOptions) => Promise<TransactionResult>
  removeData: (name: string, fee?: FeeOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                      | Fix                                                   |
| ------------------------- | ---------------------------------------------------------- | ----------------------------------------------------- |
| `VALIDATION_ERROR`        | The name or value is over 64 bytes, or empty.              | Shorten it. Use `removeData()` to delete an entry.    |
| `WALLET_NOT_CONNECTED`    | No wallet is connected.                                    | Call `connect()` from `useWallet` first.              |
| `WRONG_NETWORK`           | The wallet is on a different network than the provider.    | Switch the wallet to testnet.                         |
| `NETWORK_ERROR`           | The device is offline.                                     | Reconnect and try again. Nothing was signed.          |
| `WALLET_REQUEST_REJECTED` | The user declined in the wallet.                           | Nothing was submitted.                                |
| `TX_TIMEOUT`              | Horizon returned 504. `err.hash` is set.                   | Poll `useTransaction(err.hash)` before retrying.      |
| `LOW_RESERVE`             | Each new entry raises the account's minimum balance.       | Fund the account with more XLM on testnet.            |

## Notes

- Each data entry adds one subentry, which raises the account's minimum XLM balance by half a lumen.
- Removing an entry that does not exist fails on the network.
- After a successful write, the account cache is invalidated, so `useAccount` and `useBalance` refetch.
- Values are text. Binary values written by other tools are decoded as UTF-8, which may not round-trip.

## Related hooks

- [`useAccount`](./use-account.md) — read the entries as `account.data`.
- [`useWallet`](./use-wallet.md) — connect the account you write to.
