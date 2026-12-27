# useResolveRecipient

Resolves a recipient input (G..., M..., or `name*domain`) into a destination and memo.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useResolveRecipient } from "@use-stellar/vue"
```

## Basic usage

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useResolveRecipient } from "@use-stellar/vue"

const input = ref("alice*example.com")
const { recipient, kind, loading, error } = useResolveRecipient({ input })
</script>

<template>
  <input v-model="input" placeholder="G..., M..., or name*domain" />
  <p v-if="loading">Resolving...</p>
  <p v-else-if="error">Error: {{ error.message }}</p>
  <p v-else-if="recipient">Send to {{ recipient.destination }} ({{ kind }})</p>
</template>
```

## Parameters

| Parameter    | Type                                    | Required | Default | Description                                          |
| ------------ | --------------------------------------- | -------- | ------- | ---------------------------------------------------- |
| `input`      | `MaybeRefOrGetter<string \| undefined>` | No       | `""`    | Recipient value to resolve. Accepts a ref or getter. |
| `debounceMs` | `MaybeRefOrGetter<number \| undefined>` | No       | `300`   | Wait after the last change before resolving.         |

## Return values

| Property    | Type                                                                                   | Description                                                                                       |
| ----------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `recipient` | `Ref<ResolvedRecipient \| null>`                                                       | Resolved recipient, or `null` when empty/loading/error.                                           |
| `kind`      | `ComputedRef<"account" \| "muxed" \| "federation" \| "contract" \| "invalid" \| null>` | Detected from the input at once, without waiting for the network. `null` when the input is empty. |
| `loading`   | `Ref<boolean>`                                                                         | `true` while resolving.                                                                           |
| `error`     | `Ref<StellarError \| null>`                                                            | Resolution error, or `null`.                                                                      |

## Examples

### Example 1 — resolve a federated address

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useResolveRecipient } from "@use-stellar/vue"

const input = ref("alice*example.com")
const { recipient, loading } = useResolveRecipient({ input })
</script>

<template>
  <p v-if="loading">Resolving...</p>
  <p v-else>{{ recipient?.destination }}</p>
</template>
```

### Example 2 — use resolved destination for a payment

```vue
<script setup lang="ts">
import { ref, computed } from "vue"
import { useResolveRecipient } from "@use-stellar/vue"

const to = ref("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF")
const { recipient } = useResolveRecipient({ input: to })
const destination = computed(() => recipient.value?.destination ?? "")
</script>

<template>
  <input v-model="to" />
  <p>Destination: {{ destination }}</p>
</template>
```

### Example 3 — error handling

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useResolveRecipient } from "@use-stellar/vue"

const input = ref("not-a-real-recipient")
const { recipient, error, loading } = useResolveRecipient({ input, debounceMs: 300 })
</script>

<template>
  <p v-if="loading">Resolving...</p>
  <p v-else-if="error">Cannot resolve recipient: {{ error.message }}</p>
  <p v-else-if="recipient">Resolved: {{ recipient.destination }}</p>
</template>
```

## Common errors

| Code               | When it happens                                                                    | What to do                                   |
| ------------------ | ---------------------------------------------------------------------------------- | -------------------------------------------- |
| `VALIDATION_ERROR` | Input is not a valid G.../M.../federated recipient, or is a C... contract address. | Ask for a classic/muxed/federated recipient. |
| `FEDERATION_ERROR` | Federation lookup failed.                                                          | Check the federated name and try again.      |

## Related

- [useSendPayment](/vue/use-send-payment) — send a payment to the resolved destination.
