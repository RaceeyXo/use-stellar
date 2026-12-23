# useSep38Quote

Gets an exchange rate between a Stellar asset and another asset or currency from an anchor's SEP-38 quote server.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useSep38Quote } from "use-stellar"
```

## Basic usage

This example runs as-is inside an app already wrapped in `StellarProvider`. It shows how much testnet USDC 100 USD buys.

```tsx
import { useSep38Quote } from "use-stellar"

function DepositPreview() {
  const { quote, loading, error } = useSep38Quote({
    homeDomain: "testanchor.stellar.org",
    sellAsset: "iso4217:USD",
    buyAsset: "stellar:USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    sellAmount: "100",
  })

  if (loading) return <p>Getting a price…</p>
  if (error) return <p>Error: {error.message}</p>
  if (!quote) return null

  return <p>You receive about {quote.buyAmount} USDC.</p>
}
```

## Parameters

| Parameter            | Type                              | Required | Default        | Description                                                                 |
| -------------------- | --------------------------------- | -------- | -------------- | --------------------------------------------------------------------------- |
| `homeDomain`         | `string \| null`                  | Yes      | —              | The anchor's domain. Its `stellar.toml` must set `ANCHOR_QUOTE_SERVER`.     |
| `sellAsset`          | `string`                          | Yes      | —              | What the user gives, e.g. `"iso4217:USD"` or `"stellar:CODE:ISSUER"`.       |
| `buyAsset`           | `string`                          | Yes      | —              | What the user receives, in the same format.                                 |
| `sellAmount`         | `string`                          | One of   | —              | The amount the user gives. Pass this or `buyAmount`, not both.              |
| `buyAmount`          | `string`                          | One of   | —              | The amount the user wants to receive.                                       |
| `type`               | `"indicative" \| "firm"`          | No       | `"indicative"` | `"indicative"` is an estimate. `"firm"` is a binding quote.                 |
| `token`              | `string \| null`                  | Firm     | —              | The SEP-10 token from `useSep10Auth`. Required for a firm quote.            |
| `context`            | `"sep6" \| "sep24" \| "sep31"`    | No       | `"sep6"`       | The flow that will use the quote.                                           |
| `sellDeliveryMethod` | `string`                          | No       | —              | How the user sends off-chain funds, from the anchor's `/info`.              |
| `buyDeliveryMethod`  | `string`                          | No       | —              | How the user receives off-chain funds.                                      |
| `countryCode`        | `string`                          | No       | —              | ISO 3166 country code, when the anchor prices by country.                   |
| `expireAfter`        | `Date`                            | No       | —              | Firm quotes only. The earliest expiry you ask the anchor for.               |
| `enabled`            | `boolean`                         | No       | `true`         | Set `false` to send nothing.                                                |
| `staleTime`          | `number`                          | No       | Provider value | Indicative prices only. How long, in ms, a price is reused.                 |

## Return values

| Property    | Type                   | Description                                                                          |
| ----------- | ---------------------- | ------------------------------------------------------------------------------------ |
| `quote`     | `Sep38Quote \| null`   | The price. Amounts are strings. `null` while loading or on error.                    |
| `expiresAt` | `Date \| null`         | When a firm quote stops being honoured. `null` for an indicative price.              |
| `expired`   | `boolean`              | `true` once `expiresAt` has passed.                                                  |
| `loading`   | `boolean`              | `true` while the anchor's `stellar.toml` or the price is loading.                   |
| `error`     | `StellarError \| null` | The error, or `null`.                                                                |
| `refetch`   | `() => void`           | Asks for a new price or a new firm quote.                                            |

## Examples

### Example 1 — an estimate before the user commits

Components that ask for the same price share one request.

```tsx
import { useSep38Quote } from "use-stellar"

function Estimate() {
  const { quote } = useSep38Quote({
    homeDomain: "testanchor.stellar.org",
    sellAsset: "iso4217:USD",
    buyAsset: "stellar:USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    buyAmount: "50",
  })

  return quote ? <p>50 USDC costs {quote.sellAmount} USD.</p> : null
}
```

### Example 2 — a firm quote with a countdown

A firm quote needs a SEP-10 token. Pass its `id` to the deposit request. When `expired` turns `true`, ask the user before you call `refetch()`.

```tsx
import { useSep10Auth, useSep38Quote } from "use-stellar"

function FirmQuote() {
  const { token, authenticate } = useSep10Auth({ homeDomain: "testanchor.stellar.org" })
  const { quote, expiresAt, expired, refetch } = useSep38Quote({
    homeDomain: "testanchor.stellar.org",
    type: "firm",
    token,
    context: "sep24",
    sellAsset: "iso4217:USD",
    buyAsset: "stellar:USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    sellAmount: "100",
  })

  if (!token) return <button onClick={() => authenticate()}>Sign in to the anchor</button>
  if (!quote) return <p>Getting a quote…</p>

  return (
    <div>
      <p>
        Quote {quote.id}: {quote.buyAmount} USDC
      </p>
      {expired ? (
        <button onClick={refetch}>This quote expired. Get a new one</button>
      ) : (
        <p>Valid until {expiresAt?.toLocaleTimeString()}</p>
      )}
    </div>
  )
}
```

### Example 3 — handling errors and retrying

```tsx
import { useSep38Quote } from "use-stellar"

function QuoteWithRetry() {
  const { quote, error, refetch } = useSep38Quote({
    homeDomain: "testanchor.stellar.org",
    sellAsset: "iso4217:USD",
    buyAsset: "stellar:USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    sellAmount: "100",
  })

  if (error) {
    return (
      <div>
        <p>Could not get a price: {error.message}</p>
        <button onClick={refetch}>Try again</button>
      </div>
    )
  }

  return <p>{quote ? `${quote.buyAmount} USDC` : "Loading…"}</p>
}
```

## TypeScript

```ts
import type { StellarError } from "use-stellar"

interface Sep38Quote {
  type: "indicative" | "firm"
  id: string | null
  price: string
  totalPrice: string
  sellAsset: string
  sellAmount: string
  buyAsset: string
  buyAmount: string
  fee: {
    total: string
    asset: string
    details?: { name: string; amount: string; description?: string }[]
  } | null
  expiresAt: Date | null
}

interface UseSep38QuoteReturn {
  quote: Sep38Quote | null
  expiresAt: Date | null
  expired: boolean
  loading: boolean
  error: StellarError | null
  refetch: () => void
}
```

## Common errors

| Error message                                           | Cause                                                          | Fix                                                           |
| ------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| `"This anchor does not support SEP-38 quotes…"`         | The anchor's `stellar.toml` has no `ANCHOR_QUOTE_SERVER`.      | Use an anchor that supports SEP-38.                           |
| `"A firm quote needs a SEP-10 token…"`                  | `type: "firm"` without `token`.                                | Authenticate with `useSep10Auth` and pass its `token`.        |
| `"Pass exactly one of sellAmount and buyAmount."`       | Both amounts, or neither, were passed.                         | Pass one amount.                                              |
| `"The quote server responded 400: …"`                   | The anchor refused the request, e.g. an unsupported pair.     | Check the assets against the anchor's `GET /info`.            |
| `"The quote server responded 403"`                      | The SEP-10 token expired or belongs to another anchor.         | Call `authenticate()` again.                                  |

## Notes

- Amounts and prices are strings, exactly as the anchor sent them. Do not convert them to numbers for display.
- A firm quote is never replaced on its own, not even after it expires. Call `refetch()` when the user wants a new one.
- An indicative price is cached like any other query and shared between components.

## Related hooks

- [`useAnchor`](./use-anchor.md) — returns `quoteServer` from the anchor's `stellar.toml`.
- [`useSep10Auth`](./use-sep10-auth.md) — the token a firm quote needs.
- [`useSep12`](./use-sep12.md) — identify the customer before a deposit.
