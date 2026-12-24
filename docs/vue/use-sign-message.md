# useSignMessage

Signs a plain message with the connected wallet using SEP-53.

## Installation

```bash
npm install use-stellar @stellar/stellar-sdk
```

## Import

```ts
import { useSignMessage } from "@use-stellar/vue"
```

## Basic usage

```vue
<script setup lang="ts">
import { useSignMessage, useWallet } from "@use-stellar/vue"

const { connected } = useWallet()
const { signMessage, loading, error, result } = useSignMessage()

async function signIn() {
  const signed = await signMessage("example.com wants you to sign in.\nNonce: 5d1e")
  if (signed) {
    console.log(signed.signature)
  }
}
</script>

<template>
  <button :disabled="!connected || loading" @click="signIn">Sign message</button>
  <p v-if="error">Error: {{ error.message }}</p>
  <p v-else-if="result">Signed by {{ result.address }}</p>
</template>
```

## Parameters

This composable takes no parameters.

## Return values

| Property      | Type                                                  | Description                                                   |
| ------------- | ----------------------------------------------------- | ------------------------------------------------------------- |
| `signMessage` | `(message: string) => Promise<SignedMessage \| null>` | Signs a message. Resolves `null` on failure and sets `error`. |
| `loading`     | `Ref<boolean>`                                        | `true` while signing is in progress.                          |
| `error`       | `ShallowRef<StellarError \| null>`                    | Error from the last attempt, or `null`.                       |
| `result`      | `ShallowRef<SignedMessage \| null>`                   | The last successful signed message.                           |
| `reset`       | `() => void`                                          | Clears `loading`, `error`, and `result`.                      |

## Examples

### Example 1 — sign a login message

```vue
<script setup lang="ts">
import { useSignMessage } from "@use-stellar/vue"

const { signMessage } = useSignMessage()

async function handleSign() {
  await signMessage("example.com wants you to sign in.\nNonce: testnet-nonce")
}
</script>

<template>
  <button @click="handleSign">Sign in</button>
</template>
```

### Example 2 — show the signature

```vue
<script setup lang="ts">
import { useSignMessage } from "@use-stellar/vue"

const { signMessage, result, loading } = useSignMessage()
</script>

<template>
  <button :disabled="loading" @click="signMessage('hello from testnet')">Sign</button>
  <p v-if="result">Signature (base64): {{ result.signature }}</p>
</template>
```

### Example 3 — error handling

```vue
<script setup lang="ts">
import { useSignMessage } from "@use-stellar/vue"

const { signMessage, error, reset } = useSignMessage()

async function run() {
  const signed = await signMessage("example.com wants you to sign in.\nNonce: 5d1e")
  if (!signed) {
    console.error(error.value?.code)
  }
}
</script>

<template>
  <button @click="run">Sign</button>
  <button v-if="error" @click="reset()">Clear error</button>
  <p v-if="error">{{ error.message }}</p>
</template>
```

## Common errors

| Code                      | When it happens                              | What to do                                                         |
| ------------------------- | -------------------------------------------- | ------------------------------------------------------------------ |
| `WALLET_NOT_CONNECTED`    | No wallet is connected.                      | Connect a wallet before calling `signMessage()`.                   |
| `WALLET_UNSUPPORTED`      | The connected wallet cannot sign messages.   | Ask the user to use a wallet that supports SEP-53 message signing. |
| `WALLET_REQUEST_REJECTED` | The user rejected the request in the wallet. | Let the user try again.                                            |

## Related

- [useWallet](/vue/use-wallet) — connect a wallet before signing.
