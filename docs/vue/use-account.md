# useAccount

Reads a Stellar account's sequence, balances, signers, thresholds, and subentry count from Horizon. Within the same Vue runtime, calls for the same account share cached data and in-flight requests with `useBalance`.

Within one runtime, avoid calling `useAccountExists` for an address also queried by `useAccount` or `useBalance`. Its `{ exists, reason }` result currently uses the same cache key as the account record.

## Example

Install `createStellarPlugin({ network: "testnet" })` on your app, then call the composable in a component.

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useAccount } from "@use-stellar/vue"

const address = ref("GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5")
const { account, loading, error, isStale, refetch } = useAccount({ address })
</script>

<template>
  <p v-if="loading">Loading account…</p>
  <p v-if="account">Sequence {{ account.sequence }}</p>
  <p v-if="isStale">Showing the last successful result.</p>
  <div v-if="error">
    <p>{{ error.message }}</p>
    <button type="button" @click="refetch">Try again</button>
  </div>
</template>
```

## Options

Options accept a plain value, a Vue ref, or a getter.

| Option       | Description                                                                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `address`    | Defaults to the runtime wallet address when omitted. A null, undefined, or blank address from a ref or getter leaves the query idle. A direct null or blank value also leaves it idle. |
| `staleTime`  | Milliseconds before cached data becomes stale. Uses the query cache default when omitted.                                                                                              |
| `maxRetries` | Maximum retries after a rate limit (429), honoring `Retry-After`. Defaults to 3. Set to 0 to disable retries.                                                                          |

## Return values

| Field     | Type                                | Description                                                                         |
| --------- | ----------------------------------- | ----------------------------------------------------------------------------------- |
| `account` | `ComputedRef<AccountInfo \| null>`  | The normalized account, or null before any successful fetch.                        |
| `loading` | `ComputedRef<boolean>`              | Whether an account request is in progress.                                          |
| `error`   | `ComputedRef<StellarError \| null>` | The typed failure, such as `ACCOUNT_NOT_FOUND`, `RATE_LIMITED`, or `NETWORK_ERROR`. |
| `isStale` | `ComputedRef<boolean>`              | Whether a failed refresh left a previous result visible.                            |
| `refetch` | `() => Promise<void>`               | Requests fresh data for the current address.                                        |

Templates unwrap the computed refs automatically. Use `.value` when reading them in scripts. Component queries start after mount.
