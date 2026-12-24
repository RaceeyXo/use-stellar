# useOperations

Fetches operations for an account or a transaction, one page at a time.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useOperations } from "@use-stellar/vue"
```

## Basic usage

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useOperations } from "@use-stellar/vue"

const address = ref("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF")
const { operations, loading, error, fetchNext, hasNext } = useOperations({ address })
</script>

<template>
  <p v-if="loading">Loading...</p>
  <p v-else-if="error">Error: {{ error.message }}</p>
  <ul v-else>
    <li v-for="op in operations" :key="op.id">{{ op.type }} ({{ op.txHash }})</li>
  </ul>
  <button :disabled="!hasNext" @click="fetchNext()">Next page</button>
</template>
```

## Parameters

| Parameter         | Type                                             | Required | Default          | Description                                                       |
| ----------------- | ------------------------------------------------ | -------- | ---------------- | ----------------------------------------------------------------- |
| `address`         | `MaybeRefOrGetter<string \| null \| undefined>`  | No       | connected wallet | Account whose operations to list.                                 |
| `transactionHash` | `MaybeRefOrGetter<string \| null \| undefined>`  | No       | —                | List operations for one transaction instead. Wins over `address`. |
| `limit`           | `MaybeRefOrGetter<number \| undefined>`          | No       | `10`             | Records per page.                                                 |
| `order`           | `MaybeRefOrGetter<"asc" \| "desc" \| undefined>` | No       | `"desc"`         | Sort order.                                                       |
| `cursor`          | `MaybeRefOrGetter<string \| undefined>`          | No       | —                | Starting cursor.                                                  |
| `staleTime`       | `MaybeRefOrGetter<number \| undefined>`          | No       | provider default | Time in ms before cached data is considered stale.                |
| `maxRetries`      | `MaybeRefOrGetter<number \| undefined>`          | No       | `3`              | Automatic retries on retriable failures. Set `0` to disable.      |

## Return values

| Property     | Type                                 | Description                                                     |
| ------------ | ------------------------------------ | --------------------------------------------------------------- |
| `operations` | `ComputedRef<NormalizedOperation[]>` | Operations on the current page.                                 |
| `loading`    | `ComputedRef<boolean>`               | `true` while loading.                                           |
| `error`      | `ComputedRef<StellarError \| null>`  | Error from the last request, or `null`.                         |
| `isStale`    | `ComputedRef<boolean>`               | `true` when an error is shown while previous operations remain. |
| `refetch`    | `() => Promise<void>`                | Refetch the current page.                                       |
| `fetchNext`  | `() => Promise<void>`                | Load the next page.                                             |
| `fetchPrev`  | `() => Promise<void>`                | Load the previous page.                                         |
| `hasNext`    | `ComputedRef<boolean>`               | Whether a next page exists.                                     |
| `hasPrev`    | `ComputedRef<boolean>`               | Whether a previous page exists.                                 |

## Examples

### Example 1 — account operations

```vue
<script setup lang="ts">
import { useOperations } from "@use-stellar/vue"

const { operations, loading } = useOperations({
  address: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
})
</script>

<template>
  <p v-if="loading">Loading...</p>
  <ul v-else>
    <li v-for="op in operations" :key="op.id">{{ op.type }}</li>
  </ul>
</template>
```

### Example 2 — transaction operations

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useOperations } from "@use-stellar/vue"

const hash = ref("abc123")
const { operations, refetch } = useOperations({ transactionHash: hash })
</script>

<template>
  <button @click="refetch()">Reload</button>
  <pre>{{ operations.length }}</pre>
</template>
```

### Example 3 — error handling

```vue
<script setup lang="ts">
import { useOperations } from "@use-stellar/vue"

const { operations, error, isStale, fetchNext, hasNext } = useOperations({
  address: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  limit: 5,
})
</script>

<template>
  <p v-if="error">Could not load operations: {{ error.message }}</p>
  <p v-if="isStale">Showing the last loaded page.</p>
  <ul>
    <li v-for="op in operations" :key="op.id">{{ op.type }}</li>
  </ul>
  <button :disabled="!hasNext" @click="fetchNext()">Next</button>
</template>
```

## Common errors

| Code               | When it happens                                       | What to do                                            |
| ------------------ | ----------------------------------------------------- | ----------------------------------------------------- |
| `VALIDATION_ERROR` | Neither `address` nor `transactionHash` is available. | Pass an address/transaction hash or connect a wallet. |
| `HORIZON_ERROR`    | Horizon request failed.                               | Check network/Horizon config and retry.               |

## Related

- [useTransactionHistory](/vue/use-transaction-history) — list transactions for an account.
- [usePayments](/vue/use-payments) — list payment-like operations.
