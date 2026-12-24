# useSep12

Reads and submits the customer details an anchor needs (SEP-12 KYC) before it moves money.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useSep12 } from "use-stellar"
```

## Basic usage

This example runs as-is inside an app already wrapped in `StellarProvider`, with a wallet connected via `useWallet`. It needs a SEP-10 token, so it signs in first.

```tsx
import { useSep10Auth, useSep12 } from "use-stellar"

function KycStatus() {
  const { token, authenticate } = useSep10Auth({ homeDomain: "testanchor.stellar.org" })
  const { status, fields, loading, error } = useSep12({
    homeDomain: "testanchor.stellar.org",
    token,
  })

  if (!token) return <button onClick={() => authenticate()}>Sign in to the anchor</button>
  if (loading) return <p>Loading…</p>
  if (error) return <p>Error: {error.message}</p>

  return (
    <div>
      <p>Status: {status}</p>
      {status === "NEEDS_INFO" && <p>The anchor needs: {Object.keys(fields).join(", ")}</p>}
    </div>
  )
}
```

## Parameters

| Parameter    | Type             | Required | Default             | Description                                                          |
| ------------ | ---------------- | -------- | ------------------- | -------------------------------------------------------------------- |
| `homeDomain` | `string \| null` | Yes      | —                   | The anchor's domain. Its `stellar.toml` must set `KYC_SERVER`.       |
| `token`      | `string \| null` | Yes      | —                   | The SEP-10 token from `useSep10Auth`. Nothing is sent without it.    |
| `account`    | `string`         | No       | The token's account | The customer's account. `remove()` falls back to the wallet address. |
| `memo`       | `string`         | No       | —                   | Identifies one customer of a shared account.                         |
| `type`       | `string`         | No       | —                   | The customer type the anchor defines, e.g. `"sep6-deposit"`.         |
| `lang`       | `string`         | No       | —                   | Language for the field descriptions, e.g. `"en"`.                    |
| `autoFetch`  | `boolean`        | No       | `true`              | Read the status as soon as the anchor and token are ready.           |

## Return values

| Property         | Type                                                               | Description                                                                |
| ---------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `customer`       | `Sep12Customer \| null`                                            | The whole response: `id`, `status`, `fields`, `providedFields`, `message`. |
| `status`         | `"NEEDS_INFO" \| "PROCESSING" \| "ACCEPTED" \| "REJECTED" \| null` | Where the customer stands with the anchor.                                 |
| `fields`         | `Record<string, Sep12FieldDescription>`                            | The fields the anchor still needs. Build your form from these.             |
| `providedFields` | `Record<string, Sep12ProvidedField>`                               | Fields already sent, with their review status. Values are never returned.  |
| `loading`        | `boolean`                                                          | `true` while the anchor or the status is loading.                          |
| `submitting`     | `boolean`                                                          | `true` while `submit()` or `remove()` runs.                                |
| `error`          | `StellarError \| null`                                             | The error, or `null`.                                                      |
| `refetch`        | `() => Promise<void>`                                              | Reads the status again.                                                    |
| `submit`         | `(fields: Record<string, string \| Blob>) => Promise<string>`      | Sends values, then reads the status again. Resolves to the customer id.    |
| `remove`         | `() => Promise<void>`                                              | Deletes the customer's data on the anchor.                                 |

## Examples

### Example 1 — a form built from the anchor's fields

Each field says its `type` and whether it is `optional`. A `binary` field is a file.

```tsx
import type { FormEvent } from "react"
import { useSep10Auth, useSep12 } from "use-stellar"

function KycForm() {
  const { token } = useSep10Auth({ homeDomain: "testanchor.stellar.org" })
  const { fields, submit, submitting } = useSep12({
    homeDomain: "testanchor.stellar.org",
    token,
    type: "sep6-deposit",
  })

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values: Record<string, string | Blob> = {}
    for (const [name, value] of form.entries()) values[name] = value
    await submit(values)
  }

  return (
    <form onSubmit={handleSubmit}>
      {Object.entries(fields).map(([name, field]) => (
        <label key={name}>
          {field.description}
          {field.choices ? (
            <select name={name} required={!field.optional}>
              {field.choices.map(choice => (
                <option key={choice}>{choice}</option>
              ))}
            </select>
          ) : (
            <input
              name={name}
              type={field.type === "binary" ? "file" : field.type === "date" ? "date" : "text"}
              required={!field.optional}
            />
          )}
        </label>
      ))}
      <button disabled={submitting}>Send</button>
    </form>
  )
}
```

### Example 2 — show the review result

```tsx
import { useSep10Auth, useSep12 } from "use-stellar"

function KycResult() {
  const { token } = useSep10Auth({ homeDomain: "testanchor.stellar.org" })
  const { status, customer, refetch } = useSep12({ homeDomain: "testanchor.stellar.org", token })

  if (status === "ACCEPTED") return <p>You are verified.</p>
  if (status === "REJECTED") return <p>Verification failed: {customer?.message}</p>
  if (status === "PROCESSING") return <button onClick={() => refetch()}>Check again</button>
  return null
}
```

### Example 3 — handling errors and deleting data

```tsx
import { useSep10Auth, useSep12 } from "use-stellar"

function KycSettings() {
  const { token } = useSep10Auth({ homeDomain: "testanchor.stellar.org" })
  const { remove, error, refetch, submitting } = useSep12({
    homeDomain: "testanchor.stellar.org",
    token,
  })

  if (error) {
    return (
      <div>
        <p>Something went wrong: {error.message}</p>
        <button onClick={() => refetch()}>Try again</button>
      </div>
    )
  }

  return (
    <button disabled={submitting} onClick={() => remove().catch(() => undefined)}>
      Delete my data from the anchor
    </button>
  )
}
```

## TypeScript

```ts
import type { StellarError } from "use-stellar"

type Sep12Status = "ACCEPTED" | "PROCESSING" | "NEEDS_INFO" | "REJECTED"

interface Sep12FieldDescription {
  type: "string" | "binary" | "number" | "date"
  description: string
  choices?: string[]
  optional: boolean
}

interface Sep12ProvidedField extends Sep12FieldDescription {
  status?: "ACCEPTED" | "PROCESSING" | "REJECTED" | "VERIFICATION_REQUIRED"
  error?: string
}

interface Sep12Customer {
  id: string | null
  status: Sep12Status
  fields: Record<string, Sep12FieldDescription>
  providedFields: Record<string, Sep12ProvidedField>
  message: string | null
}

interface UseSep12Return {
  customer: Sep12Customer | null
  status: Sep12Status | null
  fields: Record<string, Sep12FieldDescription>
  providedFields: Record<string, Sep12ProvidedField>
  loading: boolean
  submitting: boolean
  error: StellarError | null
  refetch: () => Promise<void>
  submit: (fields: Record<string, string | Blob>) => Promise<string>
  remove: () => Promise<void>
}
```

## Common errors

| Error message                                  | Cause                                            | Fix                                                    |
| ---------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------ |
| `"This anchor does not support SEP-12…"`       | The anchor's `stellar.toml` has no `KYC_SERVER`. | Use an anchor that supports SEP-12.                    |
| `"SEP-12 needs a SEP-10 token…"`               | `submit()` or `remove()` ran without a token.    | Authenticate with `useSep10Auth` and pass its `token`. |
| `"Submitting customer details failed: … 400."` | The anchor refused a value.                      | Read `providedFields[name].error` after `refetch()`.   |
| `"Reading the customer failed: … 401."`        | The token expired.                               | Call `authenticate()` again.                           |
| `"Removing the customer failed: … 404."`       | The anchor has no data for this account.         | Nothing to delete.                                     |

## Notes

- Customer data stays in your component and the request to the anchor. It is never written to the query cache, storage, logs or error objects. An error keeps only the HTTP status.
- When any value is a `Blob` or `File`, the request is sent as `multipart/form-data`, with files after the text fields as SEP-12 requires. Otherwise it is sent as JSON.
- Field requirements change between anchors and over time. Build your form from `fields` instead of hardcoding it.

## Related hooks

- [`useSep10Auth`](./use-sep10-auth.md) — the token this hook needs.
- [`useAnchor`](./use-anchor.md) — returns `kycServer` from the anchor's `stellar.toml`.
- [`useSep38Quote`](./use-sep38-quote.md) — show a price before the deposit.
