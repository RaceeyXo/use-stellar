# useManageOffer

Places, changes and cancels offers on the Stellar decentralized exchange, signed with the connected wallet.

An offer is a standing order to trade one asset for another at a price you choose. It stays open until someone fills it or you cancel it. To list the offers an account already has, use [`useOffers`](./use-offers.md).

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useManageOffer } from "use-stellar"
```

## Basic usage

This component offers 100 testnet XLM for testnet USDC, at 0.25 USDC for each XLM.

```tsx
import { useManageOffer } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP" }

function SellXlm() {
  const { createOffer, loading, error, result } = useManageOffer()

  return (
    <div>
      <button
        disabled={loading}
        onClick={() => createOffer({ selling: "XLM", buying: USDC, amount: "100", price: "0.25" })}
      >
        {loading ? "Placing offer..." : "Sell 100 XLM"}
      </button>
      {error && <p>Error: {error.message}</p>}
      {result && <p>Placed. Transaction hash: {result.hash}</p>}
    </div>
  )
}
```

## Parameters

`useManageOffer()` takes no parameters. Its three actions take the options below.

`createOffer(params)` and `updateOffer(offerId, params)` take a `ManageOfferParams` object:

| Parameter       | Type                                 | Required | Default         | Description                                                                                          |
| --------------- | ------------------------------------ | -------- | --------------- | ---------------------------------------------------------------------------------------------------- |
| `selling`       | `Asset`                              | Yes      | —               | The asset you give away. `"XLM"` or `{ code, issuer }`.                                              |
| `buying`        | `Asset`                              | Yes      | —               | The asset you want in return. Must be different from `selling`.                                      |
| `amount`        | `string`                             | Yes      | —               | A positive decimal string. Which asset it counts depends on `side`. See [Sell or buy](#sell-or-buy). |
| `price`         | `string \| { n: number; d: number }` | Yes      | —               | A positive decimal string such as `"0.25"`, or an exact fraction such as `{ n: 1, d: 4 }`.           |
| `side`          | `"sell" \| "buy"`                    | No       | `"sell"`        | `"sell"` fixes how much you give away. `"buy"` fixes how much you receive.                           |
| `fee`           | `string`                             | No       | —               | An explicit fee bid in stroops. Wins over `feeMultiplier`.                                           |
| `feeMultiplier` | `number`                             | No       | Library default | Multiplies the network's current base fee.                                                           |

`updateOffer` also takes the `offerId: string` of the offer to change, as its first argument.

`cancelOffer(offerId, feeOptions?)` takes the `offerId: string` of the offer to cancel, and optionally `{ fee, feeMultiplier }`. It reads the offer's assets from Horizon for you.

## Return values

| Property      | Type                                                                               | Description                                                                                     |
| ------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `createOffer` | `(o: ManageOfferParams) => Promise<TransactionResult \| null>`                     | Places a new offer. Resolves to the result, or `null` on failure.                               |
| `updateOffer` | `(offerId: string, o: ManageOfferParams) => Promise<TransactionResult \| null>`    | Changes the amount or price of an existing offer. Resolves to the result, or `null` on failure. |
| `cancelOffer` | `(offerId: string, feeOptions?: FeeOptions) => Promise<TransactionResult \| null>` | Removes an offer. Resolves to the result, or `null` on failure.                                 |
| `loading`     | `boolean`                                                                          | `true` while a call is building, signing or submitting.                                         |
| `error`       | `StellarError \| null`                                                             | The error from the last call, otherwise `null`.                                                 |
| `result`      | `TransactionResult \| null`                                                        | The last result: `hash`, `status` and `ledger`. After a timeout, `status` is `"pending"`.       |
| `phase`       | `SubmissionPhase`                                                                  | Which step the call is on. See [Submission phase](#submission-phase).                           |
| `reset`       | `() => void`                                                                       | Clears `error`, `result`, `loading` and `phase`.                                                |

The actions never throw. A failure resolves to `null` and sets `error`.

## Sell or buy

Every offer trades `selling` for `buying`. `side` decides which of the two your `amount` counts, and which asset your `price` is measured in.

| `side`             | `amount` counts               | `price` means                                        |
| ------------------ | ----------------------------- | ---------------------------------------------------- |
| `"sell"` (default) | `selling`, the asset you give | Units of `buying` you want for one unit of `selling` |
| `"buy"`            | `buying`, the asset you get   | Units of `selling` you pay for one unit of `buying`  |

Here is the same trade written both ways. You hold XLM, and you want USDC at 4 XLM per USDC.

- With `side: "sell"`: `selling: "XLM"`, `buying: USDC`, `amount: "200"`, `price: "0.25"`. You give up to 200 XLM and ask 0.25 USDC for each one. You end with up to 50 USDC.
- With `side: "buy"`: `selling: "XLM"`, `buying: USDC`, `amount: "50"`, `price: "4"`. You want exactly 50 USDC and pay 4 XLM for each one. You spend up to 200 XLM.

Use `"sell"` when you know how much you want to spend. Use `"buy"` when you know how much you want to receive.

The ledger stores both kinds as sell offers. So `useOffers` shows a buy offer with its `amount` in `selling` and its `price` in `buying` per `selling`, the same as any other offer.

Pass `price` as a fraction when a decimal cannot be exact. `{ n: 1, d: 3 }` is exactly one third, where `"0.3333333"` is not.

## Submission phase

`phase` tells you which step a call is on. `useSendPayment` returns the same field.

| `phase`        | Meaning                                                                       |
| -------------- | ----------------------------------------------------------------------------- |
| `"idle"`       | Nothing in flight. Also the value after success, failure and `reset()`.       |
| `"building"`   | Loading the account and the fee, and building the transaction.                |
| `"signing"`    | Waiting for the wallet. Show "Check your wallet" here.                        |
| `"submitting"` | Sending the signed transaction to Horizon.                                    |
| `"confirming"` | Horizon has answered with the ledger result. The hook settles straight after. |

A rejected signature returns `phase` to `"idle"`. Only the latest call moves `phase`. A call that `reset()` abandoned, or that a newer call replaced, is ignored.

## Examples

### Example 1 — a buy offer

Ask for exactly 50 testnet USDC, paying at most 4 XLM for each one.

```tsx
import { useManageOffer } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP" }

function BuyUsdc() {
  const { createOffer, loading, phase } = useManageOffer()

  const label =
    phase === "signing" ? "Check your wallet..." : loading ? "Working..." : "Buy 50 USDC"

  return (
    <button
      disabled={loading}
      onClick={() =>
        createOffer({ selling: "XLM", buying: USDC, amount: "50", price: "4", side: "buy" })
      }
    >
      {label}
    </button>
  )
}
```

### Example 2 — changing and cancelling your offers

List the connected wallet's offers with `useOffers`, then change or cancel each one.

```tsx
import { useManageOffer, useOffers } from "use-stellar"

function OfferControls() {
  const { offers } = useOffers()
  const { updateOffer, cancelOffer, loading, error } = useManageOffer()

  return (
    <div>
      {offers.map(offer => (
        <div key={offer.id}>
          <span>
            {offer.amount} at {offer.price}
          </span>
          <button
            disabled={loading}
            onClick={() =>
              updateOffer(offer.id, {
                selling: offer.selling,
                buying: offer.buying,
                amount: offer.amount,
                price: { n: offer.priceR.n * 11, d: offer.priceR.d * 10 },
              })
            }
          >
            Raise price 10%
          </button>
          <button disabled={loading} onClick={() => cancelOffer(offer.id)}>
            Cancel
          </button>
        </div>
      ))}
      {error && <p>Error: {error.message}</p>}
    </div>
  )
}
```

### Example 3 — setting the fee

Every action takes the shared fee options. `cancelOffer` takes them as a second argument.

```tsx
import { useManageOffer } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP" }

function BusyNetworkOffer({ offerId }: { offerId: string }) {
  const { createOffer, cancelOffer } = useManageOffer()

  return (
    <div>
      <button
        onClick={() =>
          createOffer({
            selling: "XLM",
            buying: USDC,
            amount: "10",
            price: "0.25",
            feeMultiplier: 20,
          })
        }
      >
        Place with a high fee
      </button>
      <button onClick={() => cancelOffer(offerId, { fee: "10000" })}>
        Cancel for 10000 stroops
      </button>
    </div>
  )
}
```

### Example 4 — handling errors and timeouts

```tsx
import { useManageOffer } from "use-stellar"

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP" }

function SafeOffer() {
  const { createOffer, error, result, reset } = useManageOffer()

  const place = async () => {
    const outcome = await createOffer({
      selling: "XLM",
      buying: USDC,
      amount: "100",
      price: "0.25",
    })
    if (outcome?.status === "success") console.log("Offer placed in ledger", outcome.ledger)
  }

  if (error?.code === "TX_TIMEOUT") {
    return <p>Horizon timed out. Check transaction {result?.hash} before placing it again.</p>
  }

  if (error) {
    return (
      <div>
        <p>Could not place the offer: {error.message}</p>
        <button onClick={reset}>Dismiss</button>
      </div>
    )
  }

  return <button onClick={place}>Sell 100 XLM</button>
}
```

## TypeScript

```ts
import type {
  Asset,
  FeeOptions,
  StellarError,
  SubmissionPhase,
  TransactionResult,
} from "use-stellar"

interface ManageOfferParams extends FeeOptions {
  selling: Asset
  buying: Asset
  amount: string
  price: string | { n: number; d: number }
  side?: "sell" | "buy"
}

interface UseManageOfferReturn {
  createOffer: (o: ManageOfferParams) => Promise<TransactionResult | null>
  updateOffer: (offerId: string, o: ManageOfferParams) => Promise<TransactionResult | null>
  cancelOffer: (offerId: string, feeOptions?: FeeOptions) => Promise<TransactionResult | null>
  loading: boolean
  error: StellarError | null
  result: TransactionResult | null
  phase: SubmissionPhase
  reset: () => void
}
```

## Common errors

| Error code                | Cause                                                                                  | Fix                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `WALLET_NOT_CONNECTED`    | An action ran before a wallet was connected.                                           | Call `connect()` from `useWallet` first.                                                     |
| `WRONG_NETWORK`           | The wallet is on a different network from the provider.                                | Switch the wallet to testnet.                                                                |
| `NETWORK_ERROR`           | You are offline, or Horizon could not be reached. Nothing was signed.                  | Reconnect and try again.                                                                     |
| `VALIDATION_ERROR`        | `"Selling and buying assets must be different"`.                                       | Pick two different assets.                                                                   |
| `VALIDATION_ERROR`        | `"Amount must be positive"` or `"Price must be positive"`.                             | Pass decimal strings greater than zero, such as `"10"` or `".5"`.                            |
| `VALIDATION_ERROR`        | `"offerId is required for updateOffer"` or `"offerId is required for cancelOffer"`.    | Pass the `id` of an existing offer. `"0"` is not an offer ID.                                |
| `VALIDATION_ERROR`        | `"Cannot use liquidity pool shares in offers"`.                                        | Trade the pool's assets instead. Pool shares cannot be offered.                              |
| `NOT_FOUND`               | `cancelOffer` could not find the offer. It was already filled or cancelled.            | Refresh the list with `useOffers`.                                                           |
| `WALLET_REQUEST_REJECTED` | You declined the transaction in the wallet.                                            | Nothing was submitted. Try again when ready.                                                 |
| `INSUFFICIENT_BALANCE`    | The account does not hold enough of `selling`.                                         | Lower `amount`, or fund the account. Use Friendbot for testnet XLM.                          |
| `LOW_RESERVE`             | The account lacks the XLM reserve for one more offer.                                  | Send more XLM to the account. Each open offer locks 0.5 XLM.                                 |
| `OFFER_INVALID`           | The offer would cross another offer from the same account.                             | Change the price, or cancel your other offer first.                                          |
| `TX_TIMEOUT`              | Horizon timed out before it confirmed the transaction. `result.status` is `"pending"`. | Look up `result.hash` with `useTransaction` before you try again, or you may place it twice. |

## Notes

- There is no delete operation on Stellar. `cancelOffer` updates the offer with an amount of `"0"`. Your transaction history shows it as a "Manage Offer" operation.
- The account needs a trustline for every issued asset in the offer. Add one with `useAddTrustline` first.
- A new offer can fill at once, fully or partly, if it crosses offers already on the book.
- After a successful call, the account's offers and balances, and every cached order book on the network, are marked stale. A mounted `useOffers`, `useBalance` or `useOrderbook` reloads.
- Passive offers (`managePassiveSellOffer`) are not supported by this hook.
- Every example on this page uses testnet.

## Related hooks

- [`useOffers`](./use-offers.md) — list the offers this hook created.
- [`useOrderbook`](./use-orderbook.md) — see the prices other traders are asking before you place yours.
- [`useAddTrustline`](./use-add-trustline.md) — trust an issued asset before you trade it.
- [`useTransaction`](./use-transaction.md) — follow a transaction hash after a `TX_TIMEOUT`.
