# useContractData

Reads a contract storage entry directly, without calling a contract method.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useContractData } from "@use-stellar/vue"
```

## Basic usage

```vue
<script setup lang="ts">
import { ref } from "vue"
import { xdr } from "@stellar/stellar-sdk"
import { useContractData } from "@use-stellar/vue"

const contractId = ref("CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM")
const key = ref(xdr.ScVal.scvSymbol("COUNTER"))

const { data, loading, error } = useContractData({
  contractId,
  key,
  durability: "persistent",
})
</script>

<template>
  <p v-if="loading">Loading...</p>
  <p v-else-if="error">Error: {{ error.message }}</p>
  <p v-else>{{ data?.value ?? "No data" }}</p>
</template>
```

## Parameters

| Parameter    | Type                                                         | Required | Default          | Description                                                  |
| ------------ | ------------------------------------------------------------ | -------- | ---------------- | ------------------------------------------------------------ |
| `contractId` | `MaybeRefOrGetter<string \| undefined>`                      | Yes      | —                | The Soroban contract ID to read from.                        |
| `key`        | `MaybeRefOrGetter<xdr.ScVal \| undefined>`                   | Yes      | —                | The storage key to read (`xdr.ScVal`).                       |
| `durability` | `MaybeRefOrGetter<"temporary" \| "persistent" \| undefined>` | No       | `"persistent"`   | Storage durability to read.                                  |
| `staleTime`  | `MaybeRefOrGetter<number \| undefined>`                      | No       | provider default | Time in ms before cached data is considered stale.           |
| `maxRetries` | `MaybeRefOrGetter<number \| undefined>`                      | No       | `3`              | Automatic retries on retriable failures. Set `0` to disable. |

## Return values

| Property  | Type                                        | Description                                        |
| --------- | ------------------------------------------- | -------------------------------------------------- |
| `data`    | `ComputedRef<ContractDataEntry<T> \| null>` | The storage entry, or `null` when missing/loading. |
| `loading` | `ComputedRef<boolean>`                      | `true` while the request is in flight.             |
| `error`   | `ComputedRef<StellarError \| null>`         | Error from the last request, or `null`.            |
| `refetch` | `() => Promise<void>`                       | Manually refetch the entry.                        |

## Examples

### Example 1 — read a persistent value

```vue
<script setup lang="ts">
import { ref } from "vue"
import { xdr } from "@stellar/stellar-sdk"
import { useContractData } from "@use-stellar/vue"

const contractId = ref("CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM")
const { data, loading } = useContractData<number>({
  contractId,
  key: ref(xdr.ScVal.scvSymbol("COUNTER")),
})
</script>

<template>
  <p v-if="loading">Loading...</p>
  <p v-else>Value: {{ data?.value ?? "none" }}</p>
</template>
```

### Example 2 — reactive contract/key

```vue
<script setup lang="ts">
import { ref } from "vue"
import { xdr } from "@stellar/stellar-sdk"
import { useContractData } from "@use-stellar/vue"

const contractId = ref("CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM")
const key = ref(xdr.ScVal.scvSymbol("COUNTER"))
const { data, refetch } = useContractData({ contractId, key })
</script>

<template>
  <button @click="refetch()">Refresh</button>
  <pre>{{ data?.value }}</pre>
</template>
```

### Example 3 — error handling

```vue
<script setup lang="ts">
import { ref } from "vue"
import { xdr } from "@stellar/stellar-sdk"
import { useContractData } from "@use-stellar/vue"

const { data, error, loading } = useContractData({
  contractId: ref("CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM"),
  key: ref(xdr.ScVal.scvSymbol("COUNTER")),
})
</script>

<template>
  <p v-if="loading">Loading...</p>
  <p v-else-if="error">Could not read contract data: {{ error.message }}</p>
  <p v-else>Live until ledger: {{ data?.liveUntilLedger ?? "n/a" }}</p>
</template>
```

## Common errors

| Code               | When it happens                | What to do                                    |
| ------------------ | ------------------------------ | --------------------------------------------- |
| `VALIDATION_ERROR` | Contract ID or key is invalid. | Pass a valid contract ID and `xdr.ScVal` key. |
| `RPC_ERROR`        | Soroban RPC request failed.    | Check network/Soroban RPC config and retry.   |

## Related

- [useContractEvents](/vue/use-contract-events) — stream contract events.
- [useSorobanContract](/vue/use-soroban-contract) — call contract methods.
