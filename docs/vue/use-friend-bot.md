# useFriendBot

Funds an account with free test XLM from Friendbot, on testnet or futurenet.

## Overview

On Stellar, an address does not exist until it holds XLM. On test networks, Friendbot sends a new account free test XLM (10,000 on testnet), so you can try your app without buying any.

`useFriendBot` calls Friendbot through the same core action as the React hook. After a successful call it invalidates the funded account's cached data, so a mounted `useBalance` or `useAccount` for that address reloads at once.

**Naming:** the Vue composable is `useFriendBot`, with a capital B. The React hook is `useFriendbot`, with a lowercase b. Both do the same thing.

Friendbot exists only on test networks. On mainnet the composable refuses before any request, even if a custom network config points at the public network.

## Basic Usage

```ts
import { useFriendBot } from "@use-stellar/vue"

const { fund, funded, loading, error } = useFriendBot()

// Funds the connected wallet
await fund()

// Or any testnet address
await fund("GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5")
```

## Options

`useFriendBot` takes no options. `fund` takes one argument:

| Argument  | Type     | Required | Default                  | Description                                                                  |
| --------- | -------- | -------- | ------------------------ | ---------------------------------------------------------------------------- |
| `address` | `string` | No       | Connected wallet address | The `G...` account to fund. A plain string, read once when `fund` is called. |

To fund a reactive address, read it when you call: `fund(address.value)`.

The Friendbot URL comes from the runtime's network config. Testnet and futurenet have one by default. For a local network, set `networkConfig.friendbotUrl` on the plugin, for example `"http://localhost:8000/friendbot"` for `stellar/quickstart`.

## Return Value

| Property  | Type                                  | Description                                                                          |
| --------- | ------------------------------------- | ------------------------------------------------------------------------------------ |
| `fund`    | `(address?: string) => Promise<void>` | Calls Friendbot. Resolves when the account is funded; rejects with a `StellarError`. |
| `loading` | `Ref<boolean>`                        | `true` while the latest `fund` call is in flight.                                    |
| `error`   | `ShallowRef<StellarError \| null>`    | The latest call's failure, or `null`.                                                |
| `funded`  | `Ref<boolean>`                        | `true` after the latest call succeeded.                                              |
| `reset`   | `() => void`                          | Clears `loading`, `error` and `funded`, and ignores any call still in flight.        |

These are plain writable refs, not computed refs. Treat them as read-only; change them through `fund` and `reset`.

Only the latest call updates the refs. If you call `fund` twice, the first call's result is ignored.

## Example: Fund the Connected Wallet

```vue
<script setup lang="ts">
import { useFriendBot } from "@use-stellar/vue"

const { fund, funded, loading, error, reset } = useFriendBot()

async function handleFund() {
  try {
    await fund()
  } catch {
    // `error` holds the StellarError; it is shown below.
  }
}
</script>

<template>
  <div>
    <button :disabled="loading" @click="handleFund">
      {{ loading ? "Funding..." : "Get test XLM" }}
    </button>

    <p v-if="funded">Funded. Your balance updates on its own.</p>
    <p v-else-if="error?.code === 'ALREADY_FUNDED'">This account is already funded.</p>
    <p v-else-if="error">
      {{ error.message }}
      <button @click="reset">Dismiss</button>
    </p>
  </div>
</template>
```

## Error Handling

`fund` rejects, and `error` is set, with one of these codes:

| Code                   | Cause                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`     | The network is mainnet, the address is not a valid `G...` public key, or no Friendbot URL is configured. |
| `WALLET_NOT_CONNECTED` | No address was passed and no wallet is connected.                                                        |
| `ALREADY_FUNDED`       | The account already exists. On testnet, Friendbot funds each account only once.                          |
| `NETWORK_ERROR`        | Friendbot failed or could not be reached. `error.message` includes its status and reason.                |

When the browser is offline, `fund` rejects with `NETWORK_ERROR` before any request. In that case `error` is not set, so catch the rejection.

```ts
import { useFriendBot } from "@use-stellar/vue"

const { fund } = useFriendBot()

try {
  await fund("GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5")
} catch (err) {
  // A StellarError; err.code === "ALREADY_FUNDED" means there is nothing to do
}
```

## Server Rendering and Unmounting

- **Server rendering:** nothing runs until you call `fund`, so the composable is safe in `setup()` on the server. Call `fund` from an event handler, which only runs in the browser.
- **Unmounting:** when the component or effect scope is disposed, a call still in flight finishes, but its result is ignored: the refs are not updated after unmount. The account cache is still invalidated if funding succeeded.

## Testing

```ts
import { createStellarTestHarness } from "@use-stellar/vue/test-utils"
import { useFriendBot } from "@use-stellar/vue"

const harness = createStellarTestHarness({
  network: "testnet",
  walletAddress: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
})

const result = harness.run(() => useFriendBot())

// Mock fetch, call await result.fund(), then assert on result.funded.value.

harness.dispose()
```

See also [`useAccountExists`](./use-account-exists.md) to check whether an address needs funding.
