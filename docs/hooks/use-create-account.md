# useCreateAccount

Creates and funds a new Stellar account from the connected wallet.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useCreateAccount } from "use-stellar"
```

## Basic usage

```tsx
import { useState } from "react"
import { useCreateAccount } from "use-stellar"

function CreateAccount() {
  const [destination, setDestination] = useState("")
  const { createAccount, loading, error, result } = useCreateAccount()

  async function handleCreate() {
    try {
      await createAccount({ destination, startingBalance: "2" })
    } catch {
      // `error` holds the StellarError; the button shows it below.
    }
  }

  return (
    <div>
      <input value={destination} onChange={e => setDestination(e.target.value)} placeholder="G..." />
      <button onClick={handleCreate} disabled={loading}>
        {loading ? "Creating..." : "Create account with 2 XLM"}
      </button>
      {error && <p>Error: {error.message}</p>}
      {result?.status === "success" && <p>Created in transaction {result.hash}</p>}
    </div>
  )
}
```

## What creating an account means

On Stellar, an address is only a key pair until someone funds it. Until then it has no balance, no sequence number and no ledger entry. A payment to it fails with `DESTINATION_NOT_FOUND`.

This hook sends a `createAccount` operation. Your connected wallet signs it and pays the starting balance and the fee. The new account then exists on the ledger and can receive payments.

On testnet you can also fund a new account for free with [`useFriendbot`](./use-friend-bot.md). `useCreateAccount` works on every network, mainnet included, because it spends your own XLM.

## Minimum balance

Every account must hold a minimum balance of XLM, which it cannot spend. The minimum is two base reserves. Each trustline, offer, signer or data entry the account adds raises it by one base reserve.

The base reserve is a network setting, and validators can change it. The hook does not hardcode it. Before it builds the transaction, it reads `base_reserve_in_stroops` from the latest ledger and checks that `startingBalance` is at least two base reserves. With today's base reserve of 0.5 XLM, the minimum is 1 XLM.

A starting balance of exactly the minimum leaves the new account with nothing it can spend, not even the fee for its first transaction. Send a little more, for example 2 XLM, so the account can pay fees and add a trustline.

If `startingBalance` is below the minimum, the hook throws `VALIDATION_ERROR` before the wallet opens. The message names the current minimum.

## Parameters

This hook takes no parameters. `createAccount` takes one options object:

| Option            | Type     | Required | Default        | Description                                                                         |
| ----------------- | -------- | -------- | -------------- | ----------------------------------------------------------------------------------- |
| `destination`     | `string` | Yes      | —              | The new account's address. Must be a `G...` public key that does not exist yet.     |
| `startingBalance` | `string` | Yes      | —              | XLM to send, as a decimal string such as `"2"`. At least two base reserves.         |
| `fee`             | `string` | No       | Network fee    | Fee in stroops. Wins over `feeMultiplier`.                                          |
| `feeMultiplier`   | `number` | No       | `1`            | Multiplies the network's last base fee. Ignored when `fee` is set.                  |

`startingBalance` is a string so that no precision is lost. See [why amounts are strings](./use-send-payment.md#why-amount-must-be-a-string).

## Return values

| Property        | Type                                                        | Description                                                                                       |
| --------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `createAccount` | `(options: CreateAccountOptions) => Promise<TransactionResult>` | Validates, signs and submits. Resolves with the result and rejects with a `StellarError`.     |
| `loading`       | `boolean`                                                   | `true` from the call until it settles.                                                            |
| `error`         | `StellarError \| null`                                      | The last failure, cleared on the next call and by `reset()`.                                      |
| `result`        | `TransactionResult \| null`                                 | The last result. On `TX_TIMEOUT` it is `{ hash, status: "pending" }`.                             |
| `phase`         | `SubmissionPhase`                                           | Which step is running. See [Submission phase](#submission-phase).                                 |
| `reset`         | `() => void`                                                | Clears `loading`, `error`, `result` and `phase`.                                                  |

## Submission phase

`useCreateAccount` reports which step a submission is on through `phase`, the same field `useSendPayment` returns:

| `phase`        | Meaning                                                                         |
| :------------- | :------------------------------------------------------------------------------ |
| `"idle"`       | Nothing in flight. Also the value after success, failure, and `reset()`.        |
| `"building"`   | Checking the destination, reading the base reserve and fee, and building the transaction. |
| `"signing"`    | Waiting for the wallet. Show "Check your wallet" here.                          |
| `"submitting"` | Sending the signed transaction.                                                 |
| `"confirming"` | Horizon has answered with the ledger result; the hook settles straight after.   |

```tsx
const { createAccount, phase } = useCreateAccount()
const label = phase === "signing" ? "Check your wallet…" : phase === "idle" ? "Create account" : "Working…"
```

A rejected signature returns `phase` to `"idle"`. Only the latest call moves `phase`: a call abandoned by `reset()` or replaced by a newer call is ignored. The Vue composable exposes the same `phase` as a `Ref<SubmissionPhase>`.

## Examples

### Example 1 — create an account

```tsx
import { useCreateAccount } from "use-stellar"

function FundFriend({ friend }: { friend: string }) {
  const { createAccount, loading, result } = useCreateAccount()

  return (
    <div>
      <button onClick={() => createAccount({ destination: friend, startingBalance: "5" })} disabled={loading}>
        Give your friend a testnet account with 5 XLM
      </button>
      {result && <p>Status: {result.status}</p>}
    </div>
  )
}
```

### Example 2 — recover from `DESTINATION_NOT_FOUND`

A payment to an unfunded address fails with `DESTINATION_NOT_FOUND`. Offer to create the account instead.

```tsx
import { useState } from "react"
import { StellarError, useCreateAccount, useSendPayment } from "use-stellar"

function PaymentForm() {
  const [destination, setDestination] = useState("")
  const [amount, setAmount] = useState("10")
  const [needsCreation, setNeedsCreation] = useState(false)

  const { send, loading: sending, error: sendError } = useSendPayment()
  const { createAccount, loading: creating, error: createError } = useCreateAccount()

  async function handlePay() {
    try {
      if (needsCreation) {
        await createAccount({ destination, startingBalance: amount })
        setNeedsCreation(false)
      } else {
        await send({ to: destination, asset: "XLM", amount })
      }
    } catch (err) {
      if (err instanceof StellarError && err.code === "DESTINATION_NOT_FOUND") {
        setNeedsCreation(true)
      }
    }
  }

  return (
    <div>
      <input value={destination} onChange={e => setDestination(e.target.value)} placeholder="G..." />
      <input value={amount} onChange={e => setAmount(e.target.value)} placeholder="Amount in XLM" />
      {needsCreation && <p>This account does not exist yet. Sending will create it.</p>}
      <button onClick={handlePay} disabled={sending || creating}>
        {needsCreation ? "Create account" : "Send payment"}
      </button>
      {sendError && !needsCreation && <p>Error: {sendError.message}</p>}
      {createError && <p>Error: {createError.message}</p>}
    </div>
  )
}
```

### Example 3 — handling errors and timeouts

```tsx
import { StellarError, useCreateAccount } from "use-stellar"

function CreateWithErrors({ destination }: { destination: string }) {
  const { createAccount, error, result, reset } = useCreateAccount()

  async function handleCreate() {
    try {
      await createAccount({ destination, startingBalance: "2" })
    } catch (err) {
      if (!(err instanceof StellarError)) throw err
      if (err.code === "TX_TIMEOUT") {
        // The transaction may still land. Look it up by hash before trying again.
        console.warn(`Check transaction ${err.hash} before you retry.`)
      }
    }
  }

  if (result?.status === "pending") {
    return <p>Submitted as {result.hash}. Waiting for the network to confirm.</p>
  }

  return (
    <div>
      <button onClick={handleCreate}>Create account</button>
      {error && (
        <p>
          {error.code === "VALIDATION_ERROR" ? error.message : `Failed: ${error.code}`}
          <button onClick={reset}>Dismiss</button>
        </p>
      )}
    </div>
  )
}
```

## TypeScript

```ts
interface CreateAccountOptions extends FeeOptions {
  destination: string
  /** In XLM. Must meet the network's current base reserve. */
  startingBalance: string
}

interface UseCreateAccountReturn {
  createAccount: (options: CreateAccountOptions) => Promise<TransactionResult>
  loading: boolean
  error: StellarError | null
  result: TransactionResult | null
  phase: SubmissionPhase
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                                          | Fix                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `WALLET_NOT_CONNECTED`    | `createAccount` ran before a wallet was connected.                             | Call `connect()` from `useWallet` first.                                             |
| `WRONG_NETWORK`           | The wallet is on a different network than `StellarProvider`.                   | Switch the wallet to testnet.                                                        |
| `NETWORK_ERROR`           | The browser is offline, or Horizon could not be reached.                       | Check the connection and try again. Nothing was signed.                              |
| `VALIDATION_ERROR`        | `destination` is not a `G...` public key (a `C...` contract cannot be created). | Pass an account address.                                                             |
| `VALIDATION_ERROR`        | The destination account already exists.                                       | Send it a payment with `useSendPayment` instead.                                     |
| `VALIDATION_ERROR`        | `startingBalance` is below two base reserves.                                  | Raise it. The message names the current minimum.                                     |
| `WALLET_UNSUPPORTED`      | The connected wallet has no registered adapter.                                | Reconnect with a supported wallet.                                                   |
| `WALLET_REQUEST_REJECTED` | The user declined the signature in the wallet.                                 | Nothing was sent. Let the user try again.                                            |
| `SIGNING_FAILED`          | The wallet could not sign.                                                     | Reconnect the wallet and try again.                                                  |
| `INSUFFICIENT_BALANCE`    | Your account cannot cover the starting balance, the fee and its own reserve.   | Fund your account, for example with Friendbot on testnet.                            |
| `ALREADY_EXISTS`          | Someone created the account between the check and the submission.             | Send it a payment instead.                                                           |
| `FEE_TOO_LOW`             | The network was busy and the fee was not enough.                               | Retry with a higher `fee` or `feeMultiplier`.                                        |
| `SEQUENCE_MISMATCH`       | Another transaction from your account landed first.                            | Call `createAccount` again; it reloads the account.                                  |
| `TX_TIMEOUT`              | Horizon timed out (504) before confirming. The transaction may still succeed.  | Look up `error.hash` before retrying. `result.status` is `"pending"`.                |
| `TX_EXPIRED`              | The transaction's time bound passed before it reached a ledger.                | It can never succeed. It is safe to call `createAccount` again.                      |
| `RATE_LIMITED`            | Horizon rate-limited the request.                                              | Wait and try again.                                                                  |

## Notes

- The hook checks that the destination does not exist and that the balance meets the reserve before the wallet opens, so the user never signs a transaction that would fail on those grounds.
- After a successful creation, cached account data for your account and the new one is refreshed, so a mounted `useBalance` shows the new balances.
- The fee is read from Horizon's fee stats unless you pass `fee`.

## Related hooks

- [`useFriendbot`](./use-friend-bot.md) — funds a testnet account for free.
- [`useSendPayment`](./use-send-payment.md) — pays an account that already exists.
- [`useAccountExists`](./use-account-exists.md) — checks whether an address is funded before you choose.
