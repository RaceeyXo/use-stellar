# useFederationLookup

Resolve a Stellar federation address in `name*domain` form to an account ID and optional memo. Two consumers of the same address share the plugin's query cache and any in-flight lookup. The composable waits until the component mounts before making a request.

## Options

Each option accepts a value, a Vue ref, or a getter.

| Option       | Type of value                 | Default                               | Description                                                                                                        |
| ------------ | ----------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `address`    | `string \| null \| undefined` | None (idle)                           | The `name*domain` address to resolve. Leading and trailing whitespace is trimmed. Omitted, `null` or empty keeps the lookup idle. |
| `staleTime`  | `number \| undefined`         | Shared query default                  | Milliseconds before cached data is stale.                                                                          |
| `maxRetries` | `number \| undefined`         | `3`                                   | Additional attempts for retriable failures. Set to `0` to disable retries.                                         |

Unlike the account composables, this one does not fall back to the wallet address: that is an account ID, which federation cannot resolve. A malformed address returns `VALIDATION_ERROR` without contacting any server.

## Return values

| Property  | Type                                    | Description                                                                                                                                                                                                            |
| --------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record`  | `ComputedRef<FederationRecord \| null>` | The resolved `stellarAddress`, `accountId`, and optional `memoType` and `memo`.                                                                                                                                        |
| `loading` | `ComputedRef<boolean>`                  | Whether the active lookup is in flight.                                                                                                                                                                                |
| `error`   | `ComputedRef<StellarError \| null>`     | A typed validation or lookup failure. An explicit malformed address returns `VALIDATION_ERROR` without contacting the federation server. Other codes include `ACCOUNT_NOT_FOUND`, `RATE_LIMITED`, and `NETWORK_ERROR`. |
| `refetch` | `() => Promise<void>`                   | Requests fresh data for the current valid address.                                                                                                                                                                     |

## Debounced testnet lookup

Install the plugin with `network: "testnet"` before mounting this component. Replace the placeholder domain with your test federation server. Federation resolves against that domain and does not submit a transaction.

```vue
<script setup lang="ts">
import { ref, watch } from "vue"
import { useFederationLookup } from "@use-stellar/vue"

const input = ref("")
const debouncedAddress = ref<string | null>(null)

watch(input, (value, _previous, onCleanup) => {
  if (!value.trim()) {
    debouncedAddress.value = null
    return
  }
  const timer = setTimeout(() => {
    debouncedAddress.value = value
  }, 300)
  onCleanup(() => clearTimeout(timer))
})

const { record, loading, error } = useFederationLookup({
  address: () => debouncedAddress.value,
})
</script>

<template>
  <label>
    Federation address
    <input v-model="input" placeholder="alice*testnet.example.org" />
  </label>
  <p v-if="loading">Resolving…</p>
  <p v-else-if="error">{{ error.message }}</p>
  <p v-else-if="record">{{ record.accountId }}</p>
</template>
```
