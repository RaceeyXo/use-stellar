# useAnchor

Reads an anchor's `stellar.toml` (SEP-1) through the shared query cache and returns its signing key, service endpoints and currencies.

## Overview

An anchor is a service that moves money between Stellar and the outside world. It publishes a `stellar.toml` file at `https://<home domain>/.well-known/stellar.toml`. The file lists the anchor's SEP-10 endpoint and signing key, its SEP-6 and SEP-24 transfer servers, its KYC server and the assets it issues.

`useAnchor` fetches and parses that file. Results are cached in the shared `QueryStore`:

- Two components asking for the same home domain make one request.
- The home domain is trimmed and lowercased first, so `" TestAnchor.Stellar.org "` and `"testanchor.stellar.org"` share one entry.
- On mainnet, an `http://` home domain is refused, so a network attacker cannot choose the signing key you later trust.

The React hook takes `autoFetch`; the Vue composable takes `enabled` instead.

## Basic Usage

```ts
import { useAnchor } from "@use-stellar/vue"

const { anchor, loading, error, refetch } = useAnchor({ homeDomain: "testanchor.stellar.org" })

// anchor.value?.webAuthEndpoint, anchor.value?.transferServerSep24, ...
```

## Options

| Option       | Type                                            | Reactive | Default | Description                                                                                                    |
| ------------ | ----------------------------------------------- | -------- | ------- | -------------------------------------------------------------------------------------------------------------- |
| `homeDomain` | `MaybeRefOrGetter<string \| null \| undefined>` | Yes      | —       | The anchor's home domain, such as `"testanchor.stellar.org"`. Empty, `null` or `undefined` disables the query. |
| `enabled`    | `MaybeRefOrGetter<boolean \| undefined>`        | Yes      | `true`  | Set `false` to skip the request. `loading` stays `false`.                                                      |

Both options accept a plain value, a `ref`, or a getter such as `() => props.domain`. Changing either one re-runs the query with the new value.

## Return Value

Every return value except `refetch` is a read-only `ComputedRef`.

| Property  | Type                                | Description                                                        |
| --------- | ----------------------------------- | ------------------------------------------------------------------ |
| `anchor`  | `ComputedRef<AnchorInfo \| null>`   | The parsed file. `null` while loading, when disabled, or on error. |
| `loading` | `ComputedRef<boolean>`              | `true` while the request is in flight.                             |
| `error`   | `ComputedRef<StellarError \| null>` | The failure, or `null`.                                            |
| `refetch` | `() => Promise<void>`               | Fetches the file again, ignoring the cache's stale time.           |

```ts
interface AnchorInfo {
  homeDomain: string
  /** SEP-10 challenge signer. Required before any SEP-10 flow. */
  signingKey: string | null
  /** SEP-10 endpoint. */
  webAuthEndpoint: string | null
  /** SEP-6 deposit/withdraw. */
  transferServer: string | null
  /** SEP-24 interactive deposit/withdraw. */
  transferServerSep24: string | null
  kycServer: string | null
  currencies: AnchorCurrency[]
  /** The raw parsed document, for fields this interface does not model. */
  raw: Record<string, unknown>
}

interface AnchorCurrency {
  code: string
  issuer: string | null
  name?: string
  desc?: string
  image?: string
  isAssetAnchored?: boolean
}
```

## Example: Anchor Details

```vue
<script setup lang="ts">
import { ref } from "vue"
import { useAnchor } from "@use-stellar/vue"

const domain = ref("testanchor.stellar.org")
const { anchor, loading, error, refetch } = useAnchor({ homeDomain: domain })
</script>

<template>
  <div>
    <input v-model="domain" placeholder="Home domain" />
    <button :disabled="loading" @click="refetch">Reload</button>

    <p v-if="loading">Loading stellar.toml...</p>
    <p v-else-if="error">Could not read {{ domain }}: {{ error.message }}</p>

    <div v-else-if="anchor">
      <p>SEP-10: {{ anchor.webAuthEndpoint ?? "not supported" }}</p>
      <p>SEP-24: {{ anchor.transferServerSep24 ?? "not supported" }}</p>
      <ul>
        <li v-for="currency in anchor.currencies" :key="`${currency.code}:${currency.issuer}`">
          {{ currency.code }} {{ currency.name ?? "" }}
        </li>
      </ul>
    </div>
  </div>
</template>
```

## Error Handling

`error` is a `StellarError` with one of these codes:

| Code                | Cause                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`  | An `http://` home domain on mainnet, or a `SIGNING_KEY` that is not a valid public key. |
| `NETWORK_ERROR`     | The domain could not be reached, or the file took more than 10 seconds.                 |
| `ACCOUNT_NOT_FOUND` | The server answered 404: the domain has no `stellar.toml`.                              |
| `RATE_LIMITED`      | The server rate-limited the request.                                                    |
| `UNKNOWN`           | The file could not be parsed as TOML.                                                   |

```ts
import { useAnchor } from "@use-stellar/vue"

const { anchor, error } = useAnchor({ homeDomain: "testanchor.stellar.org" })

if (error.value?.code === "NETWORK_ERROR") {
  // Offer a retry
}
if (anchor.value && !anchor.value.webAuthEndpoint) {
  // The anchor does not support SEP-10
}
```

## Server Rendering and Unmounting

- **Server rendering:** no request is made. On the server and during hydration the composable returns `anchor: null` and `loading: false`. The request starts when the component mounts in the browser.
- **Unmounting:** when the component (or effect scope) is disposed, the composable stops listening to the cache. A request already in flight still finishes and fills the cache, so the next component to mount reads it without a new request.

## Testing

```ts
import { createStellarTestHarness } from "@use-stellar/vue/test-utils"
import { useAnchor } from "@use-stellar/vue"

const harness = createStellarTestHarness({ network: "testnet" })

const result = harness.run(() => useAnchor({ homeDomain: "testanchor.stellar.org" }))

// Mock fetch, then assert on result.anchor.value and result.error.value.

harness.dispose()
```

See also [`useSep10Auth`](./use-sep10-auth.md), which reads the same file before it signs in.
