# useResolveRecipient

Turns whatever a user pastes into a "send to" field into the address and memo `useSendPayment` needs.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useResolveRecipient } from "use-stellar"
```

## Basic usage

People paste different things into a Send form:

- a regular account address, starting with `G`
- a muxed address, starting with `M` (an account plus a number, used by exchanges)
- a federated name like `alice*testanchor.stellar.org` ([SEP-2](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0002.md))
- a contract address, starting with `C`

This hook works out which one it is, looks up federated names, and checks the account exists. A federation server can ask for a memo. If you send without it, the payment can arrive but never be credited. The hook returns that memo in the exact form `send()` takes.

```tsx
import { useState } from "react"
import { useResolveRecipient } from "use-stellar"

function RecipientField() {
  const [to, setTo] = useState("")
  const { recipient, loading, error } = useResolveRecipient({ input: to })

  return (
    <div>
      <input value={to} onChange={e => setTo(e.target.value)} placeholder="G..., M... or name*domain" />
      {loading && <p>Checking...</p>}
      {error && <p>{error.message}</p>}
      {recipient && <p>Sending to {recipient.destination}</p>}
    </div>
  )
}
```

## Parameters

| Parameter    | Type             | Required | Default | Description                                                         |
| ------------ | ---------------- | -------- | ------- | ------------------------------------------------------------------- |
| `input`      | `string \| null` | No       | —       | What the user typed. Leading and trailing spaces are ignored.       |
| `debounceMs` | `number`         | No       | `300`   | How long to wait after the last change before resolving.            |

## Return values

| Property    | Type                        | Description                                                                                   |
| ----------- | --------------------------- | --------------------------------------------------------------------------------------------- |
| `recipient` | `ResolvedRecipient \| null` | The resolved recipient. `null` while waiting, loading, or on error.                           |
| `kind`      | `RecipientKind \| null`     | `"account"`, `"muxed"`, `"federated"`, `"contract"` or `"invalid"`, known as soon as you type. |
| `loading`   | `boolean`                   | `true` from the first keystroke until the answer for the latest input arrives.               |
| `error`     | `StellarError \| null`      | Why the input could not be resolved.                                                          |

`ResolvedRecipient` has:

| Property      | Type                                          | Description                                                       |
| ------------- | --------------------------------------------- | ----------------------------------------------------------------- |
| `input`       | `string`                                      | The text that was resolved.                                       |
| `kind`        | `"account" \| "muxed" \| "federated"`         | What it was.                                                      |
| `destination` | `string`                                      | Pass this as `to`. A `G...` or `M...` address.                    |
| `accountId`   | `string`                                      | The `G...` account behind it.                                     |
| `memo`        | `MemoInput \| undefined`                      | The memo a federation server asked for. Pass it as `memo`.        |
| `exists`      | `boolean`                                     | Whether the account exists on the current network.                |

## Examples

### Example 1 — resolve, then send

Show the resolved address before the user signs, then pass `destination` and `memo` straight to `send()`.

```tsx
import { useState } from "react"
import { useResolveRecipient, useSendPayment } from "use-stellar"

function SendForm() {
  const [to, setTo] = useState("")
  const { recipient } = useResolveRecipient({ input: to })
  const { send, loading } = useSendPayment()

  return (
    <div>
      <input value={to} onChange={e => setTo(e.target.value)} />
      {recipient && (
        <p>
          {recipient.destination}
          {recipient.memo && ` (memo required)`}
        </p>
      )}
      <button
        disabled={!recipient || loading}
        onClick={() =>
          recipient &&
          send({ to: recipient.destination, memo: recipient.memo, asset: "XLM", amount: "1" })
        }
      >
        Send 1 XLM
      </button>
    </div>
  )
}
```

### Example 2 — warn about an unfunded account

```tsx
import { useResolveRecipient } from "use-stellar"

function FundedWarning({ to }: { to: string }) {
  const { recipient } = useResolveRecipient({ input: to })
  if (recipient && !recipient.exists) {
    return <p>This account does not exist yet. Sending XLM with useCreateAccount will create it.</p>
  }
  return null
}
```

### Example 3 — handling errors

```tsx
import { useResolveRecipient } from "use-stellar"

function RecipientStatus({ to }: { to: string }) {
  const { kind, error } = useResolveRecipient({ input: to, debounceMs: 500 })

  if (kind === "contract") return <p>That is a contract. You cannot send a payment to it.</p>
  if (kind === "invalid") return <p>That is not a Stellar address.</p>
  if (error) return <p>Could not resolve: {error.message}</p>
  return null
}
```

## TypeScript

```ts no-check
type RecipientKind = "account" | "muxed" | "federated" | "contract" | "invalid"

interface ResolvedRecipient {
  input: string
  kind: "account" | "muxed" | "federated"
  destination: string
  accountId: string
  memo?: MemoInput
  exists: boolean
}

interface UseResolveRecipientReturn {
  recipient: ResolvedRecipient | null
  kind: RecipientKind | null
  loading: boolean
  error: StellarError | null
}
```

## Common errors

| Error code         | Cause                                                              | Fix                                                                    |
| ------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `VALIDATION_ERROR` | The input is a contract address.                                   | Call the contract with `useSorobanWrite`. A payment cannot reach it.   |
| `VALIDATION_ERROR` | The input is not a valid address, or its checksum is wrong.        | Ask the user to check what they pasted.                                |
| `VALIDATION_ERROR` | The federation server returned something that is not an account.  | The federated name is misconfigured. Ask for a `G...` address instead. |
| `INVALID_MEMO`     | The federation server returned a memo type `send()` cannot use.    | Contact the receiving service.                                         |
| `ACCOUNT_NOT_FOUND` | The federation server has no record for the name.                 | Check the spelling of the name.                                        |

## Notes

- Nothing is resolved until the user stops typing for `debounceMs`. A slow answer for older input never replaces the answer for newer input.
- `send()` is not changed. You choose when to send, so the user can see the resolved address before they sign.
- A muxed address carries its own id, so it never comes with a memo.
- SEP-2 sends hash memos as base64. The hook converts them to the hex string `send()` takes.
- The resolving logic is also available without React as `resolveRecipient()` from `use-stellar/core`.

## Related hooks

- [`useSendPayment`](./use-send-payment.md) — send to the resolved `destination` with its `memo`.
- [`useFederationLookup`](./use-federation-lookup.md) — the raw SEP-2 lookup this hook builds on.
- [`useAccountExists`](./use-account-exists.md) — check an account on its own.
