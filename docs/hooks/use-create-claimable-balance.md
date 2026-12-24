# useCreateClaimableBalance

Sends funds into a claimable balance that each recipient can claim later.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useCreateClaimableBalance } from "use-stellar"
```

## Basic usage

A normal payment fails when the recipient has no account, or no trustline for the asset. A claimable balance does not. The funds leave your account now and wait on the ledger. Each recipient, called a claimant, claims them when they are ready. This is how airdrops, escrow and payments to new users work on Stellar.

```tsx
import { useCreateClaimableBalance } from "use-stellar"

export function SendLater() {
  const { createClaimableBalance, loading, error, result } = useCreateClaimableBalance()

  const send = async () => {
    await createClaimableBalance({
      asset: "XLM",
      amount: "10",
      claimants: [{ destination: "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO" }],
    })
  }

  return (
    <div>
      <button onClick={() => void send().catch(() => undefined)} disabled={loading}>
        Send 10 XLM to claim later
      </button>
      {result && "balanceId" in result && <p>Balance ID: {result.balanceId}</p>}
      {error && <p>Error: {error.message}</p>}
    </div>
  )
}
```

## Parameters

This hook takes no parameters. `createClaimableBalance(options)` takes:

| Option          | Type                               | Required | Default | Description                                   |
| --------------- | ---------------------------------- | -------- | ------- | --------------------------------------------- |
| `asset`         | `Asset`                            | Yes      | —       | `"XLM"` or `{ code, issuer }`.                |
| `amount`        | `string`                           | Yes      | —       | A positive amount, such as `"10"` or `"2.5"`. |
| `claimants`     | `CreateClaimableBalanceClaimant[]` | Yes      | —       | One to ten recipients.                        |
| `fee`           | `string`                           | No       | —       | Fee in stroops. Wins over `feeMultiplier`.    |
| `feeMultiplier` | `number`                           | No       | `10`    | Multiplier on the network's current base fee. |

Each claimant has a `destination`, a `G...` address that does not have to exist yet, and an optional `condition`:

| `condition`                 | The claimant can claim                  |
| --------------------------- | --------------------------------------- |
| `{ type: "unconditional" }` | At any time. The default.               |
| `{ type: "before", date }`  | Until `date`. It must be in the future. |
| `{ type: "after", date }`   | From `date` on.                         |

`date` is a `Date` or a date string such as `"2030-01-01T00:00:00Z"`. The network works in whole seconds.

## Return values

| Property                 | Type                                                                                | Description                                                            |
| ------------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `createClaimableBalance` | `(options: CreateClaimableBalanceOptions) => Promise<CreateClaimableBalanceResult>` | Builds, signs and submits the transaction.                             |
| `loading`                | `boolean`                                                                           | `true` while a call is in flight.                                      |
| `error`                  | `StellarError \| null`                                                              | The last error, otherwise `null`.                                      |
| `result`                 | `CreateClaimableBalanceResult \| TransactionResult \| null`                         | The last result. On a timeout, `{ hash, status: "pending" }`.          |
| `phase`                  | `SubmissionPhase`                                                                   | `"idle"`, `"building"`, `"signing"`, `"submitting"` or `"confirming"`. |
| `reset`                  | `() => void`                                                                        | Clears `error`, `result` and `phase`.                                  |

The resolved result has `hash`, `status`, `ledger` and `balanceId`, the ID Horizon gives the new balance.

## Examples

### Example 1 — an escrow with a refund

The recipient can claim before the deadline. After it, you can take the funds back.

```tsx
import { useCreateClaimableBalance, useWallet } from "use-stellar"

export function Escrow() {
  const { address } = useWallet()
  const { createClaimableBalance, loading } = useCreateClaimableBalance()

  const lock = async () => {
    if (!address) return
    const deadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    const { balanceId } = await createClaimableBalance({
      asset: "XLM",
      amount: "25",
      claimants: [
        {
          destination: "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO",
          condition: { type: "before", date: deadline },
        },
        { destination: address, condition: { type: "after", date: deadline } },
      ],
    })
    console.log("Locked in", balanceId)
  }

  return (
    <button onClick={() => void lock()} disabled={loading || !address}>
      Lock 25 XLM for a week
    </button>
  )
}
```

### Example 2 — an airdrop of an issued asset

```tsx
import { useCreateClaimableBalance } from "use-stellar"

const RECIPIENTS = [
  "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO",
  "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
]

export function Airdrop() {
  const { createClaimableBalance, phase } = useCreateClaimableBalance()

  const drop = () =>
    Promise.all(
      RECIPIENTS.map(destination =>
        createClaimableBalance({
          asset: {
            code: "USDC",
            issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
          },
          amount: "5",
          claimants: [{ destination }],
        })
      )
    )

  return (
    <button onClick={() => void drop()}>
      {phase === "signing" ? "Check your wallet..." : "Send the airdrop"}
    </button>
  )
}
```

Each call is its own transaction. To give one balance to several people, put them all in `claimants`: the first to claim takes it all.

### Example 3 — handling errors

```tsx
import { StellarError, useCreateClaimableBalance } from "use-stellar"

export function SafeSend() {
  const { createClaimableBalance, error, result, reset } = useCreateClaimableBalance()

  const send = async () => {
    try {
      await createClaimableBalance({
        asset: "XLM",
        amount: "1",
        claimants: [{ destination: "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO" }],
      })
    } catch (err) {
      if (err instanceof StellarError && err.code === "TX_TIMEOUT") {
        console.log("Still pending. Look it up with useTransaction:", err.hash)
      }
    }
  }

  return (
    <div>
      <button onClick={() => void send()}>Send</button>
      {error && (
        <p>
          {error.message} <button onClick={reset}>Dismiss</button>
        </p>
      )}
      {result?.status === "pending" && <p>Waiting for the network...</p>}
    </div>
  )
}
```

## TypeScript

```ts
interface UseCreateClaimableBalanceReturn {
  createClaimableBalance: (
    options: CreateClaimableBalanceOptions
  ) => Promise<CreateClaimableBalanceResult>
  loading: boolean
  error: StellarError | null
  result: CreateClaimableBalanceResult | TransactionResult | null
  phase: SubmissionPhase
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                                                                                       | Fix                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`        | No claimants, more than 10, an invalid address, a bad date, a `before` date in the past, or an amount that is not positive. | Read `error.message`: it names the claimant.                                    |
| `WALLET_NOT_CONNECTED`    | No wallet is connected.                                                                                                     | Call `connect()` from `useWallet` first.                                        |
| `WRONG_NETWORK`           | The wallet is on another network than the app.                                                                              | Switch the wallet to testnet.                                                   |
| `NETWORK_ERROR`           | The device is offline. Nothing was signed.                                                                                  | Try again once you are back online.                                             |
| `WALLET_REQUEST_REJECTED` | The user declined to sign.                                                                                                  | Let them try again.                                                             |
| `TX_TIMEOUT`              | Horizon did not answer in time. The transaction may still land.                                                             | Look up `error.hash` with `useTransaction`.                                     |
| `INSUFFICIENT_BALANCE`    | Not enough of the asset, or not enough XLM for the reserve.                                                                 | Each claimable balance locks one base reserve per claimant until it is claimed. |

## Notes

- The balance ID is computed from your account and the transaction before it is sent. It is the same ID Horizon reports once the transaction lands.
- Until the balance is claimed, your account holds one base reserve (0.5 XLM) per claimant.
- `before` and `after` turn into the network's absolute time predicates. `after` is `not(before)`.
- The logic lives in `createClaimableBalance` from `use-stellar/core`, which has no React dependency.

## Related hooks

- [`useClaimableBalance`](./use-claimable-balance.md) — read the balances an account can claim.
- [`useSendPayment`](./use-send-payment.md) — a direct payment to an account that already exists.
