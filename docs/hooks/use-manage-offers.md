# useManageOffer

A signing hook for creating, updating, and cancelling SDEX offers.

> **Note**: Passive offers (`managePassiveSellOffer`) are explicitly out of scope for this hook.

## Cancelling an Offer
In Stellar, there is no discrete `delete` operation. Cancelling an offer is simply updating it with an `amount` of `"0"`. `useManageOffer` abstracts this into a first-class `cancelOffer` function so you never have to pass `"0"` directly, but consumers reviewing their transaction histories will see a "Manage Offer" operation instead of a delete.

## Transaction fees

`createOffer`, `updateOffer` and `cancelOffer` all accept the shared `FeeOptions`: pass `fee` for an explicit bid in stroops, or `feeMultiplier` to scale Horizon's current base fee. Without either, the default multiplier applies. `cancelOffer` takes them as an optional second argument.

```tsx
const asset = { code: "USDC", issuer: "GB...TESTNET" }
await createOffer({ selling: "XLM", buying: asset, amount: "10", price: "0.25", feeMultiplier: 20 })
await updateOffer("12345", { selling: "XLM", buying: asset, amount: "5", price: "0.3", fee: "10000" })
await cancelOffer("12345", { fee: "10000" })
```

## Usage

```tsx
import { useManageOffer } from "use-stellar"

function OfferManager() {
  const { createOffer, updateOffer, cancelOffer, loading, error } = useManageOffer()

  const placeOffer = async () => {
    await createOffer({
      selling: "XLM",
      buying: { code: "USDC", issuer: "GB...TESTNET" },
      amount: "100.5",
      price: "0.25", // Decimal strings are parsed precisely by the Stellar SDK
      side: "sell"   // Uses manageSellOffer under the hood
    })
  }

  const editOffer = async () => {
    await updateOffer("12345", {
      selling: "XLM",
      buying: { code: "USDC", issuer: "GB...TESTNET" },
      amount: "50",
      price: { n: 1, d: 4 }, // Rational price representation
    })
  }

  const deleteOffer = async () => {
    await cancelOffer("12345")
  }

  return (
    <div>
      <button onClick={placeOffer}>Place</button>
      <button onClick={editOffer}>Update</button>
      <button onClick={deleteOffer}>Cancel</button>
      {error && <p>{error.message}</p>}
    </div>
  )
}
```

## Submission phase

`useManageOffer` reports which step a submission is on through `phase`, the same field `useSendPayment` returns:

| `phase` | Meaning |
| :--- | :--- |
| `"idle"` | Nothing in flight. Also the value after success, failure, and `reset()`. |
| `"building"` | Loading the account, fees, and building the transaction. |
| `"signing"` | Waiting for the wallet. Show "Check your wallet" here. |
| `"submitting"` | Sending the signed transaction. |
| `"confirming"` | Horizon has answered with the ledger result; the hook settles straight after. |

```tsx
const { createOffer, phase } = useManageOffer()
const label = phase === "signing" ? "Check your wallet…" : phase === "idle" ? "Place offer" : "Working…"
```

A rejected signature returns `phase` to `"idle"`. Only the latest call moves `phase`: a call abandoned by `reset()` or replaced by a newer call is ignored. The Vue composable exposes the same `phase` as a `Ref<SubmissionPhase>`.
