# useSubmitOperations

Sends several operations in one Stellar transaction, with one signature.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useSubmitOperations } from "use-stellar"
```

## Basic usage

An operation is one action on Stellar, such as a payment. A transaction holds 1 to 100 of them. Either all succeed or none do. This example pays two people at once:

```tsx
import { useSubmitOperations } from "use-stellar"
import { Asset, Operation } from "@stellar/stellar-sdk"

// Testnet accounts.
const ALICE = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const BOB = "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS"

function PayTeam() {
  const { submit, loading, error, result } = useSubmitOperations()

  async function pay() {
    try {
      await submit({
        operations: [
          Operation.payment({ destination: ALICE, asset: Asset.native(), amount: "5" }),
          Operation.payment({ destination: BOB, asset: Asset.native(), amount: "7.5" }),
        ],
        memo: "Payday",
      })
    } catch {
      // `error` holds the StellarError; it is shown below.
    }
  }

  return (
    <div>
      <button onClick={pay} disabled={loading}>
        {loading ? "Paying..." : "Pay both"}
      </button>
      {error && <p>Error: {error.message}</p>}
      {result?.status === "success" && <p>Sent in {result.hash}</p>}
    </div>
  )
}
```

## Parameters

This hook takes no parameters. `submit` takes one options object:

| Option          | Type              | Required | Default | Description                                                           |
| --------------- | ----------------- | -------- | ------- | --------------------------------------------------------------------- |
| `operations`    | `xdr.Operation[]` | Yes      | —       | 1 to 100 operations from the SDK's `Operation`, applied in order.     |
| `memo`          | `MemoInput`       | No       | —       | One memo for the whole transaction.                                   |
| `fee`           | `string`          | No       | —       | Exact fee in stroops **per operation**.                               |
| `feeMultiplier` | `number`          | No       | `10`    | Multiplies the network's base fee, per operation. Ignored with `fee`. |

### What it costs

The fee is charged for each operation. The total is the fee per operation times the number of operations:

| Operations | Base fee | `feeMultiplier` | Most you can pay           |
| ---------- | -------- | --------------- | -------------------------- |
| 1          | 100      | 10              | 1,000 stroops (0.0001 XLM) |
| 2          | 100      | 10              | 2,000 stroops (0.0002 XLM) |
| 100        | 100      | 10              | 100,000 stroops (0.01 XLM) |

This is a maximum. When the network is quiet it takes only the base fee, 100 stroops per operation. A transaction that fails in the ledger still pays its fee.

## Return values

| Property  | Type                                                               | Description                                                              |
| --------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `submit`  | `(options: SubmitOperationsOptions) => Promise<TransactionResult>` | Sends the operations. Rejects with a `StellarError` on failure.          |
| `loading` | `boolean`                                                          | `true` from the call until it settles.                                   |
| `phase`   | `SubmissionPhase`                                                  | Which step the submission is on.                                         |
| `error`   | `SubmitOperationsError \| null`                                    | The last failure. See [Which operation failed](#which-operation-failed). |
| `result`  | `TransactionResult \| null`                                        | The last result. `status: "pending"` after a 504.                        |
| `reset`   | `() => void`                                                       | Clears `loading`, `error`, `result` and `phase`.                         |

### Which operation failed

When one operation causes the failure, the error has two extra fields:

- `operationIndex`: its position in `operations`, counted from 0.
- `operationCode`: the network's result code, such as `"op_underfunded"`.

Both are `undefined` when the whole transaction was refused, for example for a bad sequence number.

## Examples

### Example 1 — add a trustline and swap in one signature

```tsx
import { useSubmitOperations } from "use-stellar"
import { Asset, Operation } from "@stellar/stellar-sdk"

function BuyToken({ me, code, issuer }: { me: string; code: string; issuer: string }) {
  const { submit, loading } = useSubmitOperations()
  const token = new Asset(code, issuer)

  const buy = () =>
    submit({
      operations: [
        Operation.changeTrust({ asset: token }),
        Operation.pathPaymentStrictSend({
          sendAsset: Asset.native(),
          sendAmount: "10",
          destination: me,
          destAsset: token,
          destMin: "9",
        }),
      ],
    })

  return (
    <button disabled={loading} onClick={() => buy().catch(() => undefined)}>
      Buy {code}
    </button>
  )
}
```

### Example 2 — handling errors

```tsx
import { useSubmitOperations } from "use-stellar"
import { Asset, Operation } from "@stellar/stellar-sdk"

function PayList({ recipients }: { recipients: string[] }) {
  const { submit, error } = useSubmitOperations()

  const pay = () =>
    submit({
      operations: recipients.map(destination =>
        Operation.payment({ destination, asset: Asset.native(), amount: "1" })
      ),
    })

  return (
    <div>
      <button onClick={() => pay().catch(() => undefined)}>Pay everyone</button>
      {error?.operationIndex !== undefined && (
        <p>
          Nobody was paid. The payment to {recipients[error.operationIndex]} failed:{" "}
          {error.operationCode}
        </p>
      )}
      {error?.code === "TX_TIMEOUT" && <p>Still pending: {error.hash}</p>}
    </div>
  )
}
```

## TypeScript

```ts
import type { xdr } from "@stellar/stellar-sdk"
import type {
  FeeOptions,
  MemoInput,
  StellarError,
  SubmissionPhase,
  TransactionResult,
} from "use-stellar"

interface SubmitOperationsOptions extends FeeOptions {
  operations: xdr.Operation[]
  memo?: MemoInput
}

type SubmitOperationsError = StellarError & {
  operationIndex?: number
  operationCode?: string
}

interface UseSubmitOperationsReturn {
  submit: (options: SubmitOperationsOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: SubmitOperationsError | null
  result: TransactionResult | null
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                         | Fix                                                        |
| ------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- |
| `VALIDATION_ERROR`        | `operations` is empty or has more than 100 entries.           | Split a longer list into several transactions.             |
| `INVALID_MEMO`            | The memo is too long or malformed.                            | Keep a text memo within 28 bytes.                          |
| `WALLET_NOT_CONNECTED`    | No wallet is connected.                                       | Call `connect()` from `useWallet` first.                   |
| `WRONG_NETWORK`           | The wallet is on a different network than the provider.       | Switch the wallet to testnet.                              |
| `NETWORK_ERROR`           | The device is offline, or Horizon could not be reached.       | Reconnect and try again.                                   |
| `WALLET_REQUEST_REJECTED` | The user declined in the wallet.                              | Nothing was submitted.                                     |
| `INSUFFICIENT_BALANCE`    | An operation spends more than the account holds.              | Read `operationIndex` to find it.                          |
| `SIGNING_FAILED`          | An operation has a `source` other than the connected account. | Leave `source` out. Only the connected wallet signs.       |
| `TX_TIMEOUT`              | Horizon returned 504. The transaction may still land.         | Poll `useTransaction(error.hash)` before you submit again. |

## Notes

- Operations run in order, so a later one can rely on an earlier one.
- Contract calls cannot be batched: the network allows only one per transaction. Use [`useSorobanWrite`](./use-soroban-write.md).
- After a success, cached data for your account and every destination is refreshed.

## Related hooks

- [`useSendPayment`](./use-send-payment.md) — sends one payment.
- [`useAddTrustline`](./use-add-trustline.md) — adds one trustline.
- [`usePathPayment`](./use-path-payment.md) — makes one swap.
- [`useTransaction`](./use-transaction.md) — looks up a transaction by hash.
