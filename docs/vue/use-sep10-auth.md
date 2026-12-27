# useSep10Auth

Signs the connected wallet in to an anchor with SEP-10 and returns the anchor's session token (a JWT).

## Overview

An anchor is a service that moves money between Stellar and the outside world. Before it deposits or withdraws for an account, it needs proof that the user controls that account. SEP-10 is that proof: the anchor sends a challenge transaction that can never be submitted, the wallet signs it, and the anchor returns a token.

`authenticate()` reads the anchor's `stellar.toml`, fetches the challenge, and checks it before the wallet opens: sequence `0`, valid time bounds, the right home domain, a signature from the anchor's `SIGNING_KEY`, and the right account. A challenge that fails any check is never signed. The composable uses the same core action as the React hook, so the checks and error codes match.

Unlike the React hook, the Vue composable reads `stellar.toml` when you call `authenticate()`, not when it is created. Nothing is fetched until then.

## Basic Usage

```ts
import { useSep10Auth } from "@use-stellar/vue"

const auth = useSep10Auth({ homeDomain: "testanchor.stellar.org" })

const token = await auth.authenticate()
// auth.authenticated.value === true
```

## Options

| Option             | Type                                                              | Reactive | Default                  | Description                                                                                          |
| ------------------ | ----------------------------------------------------------------- | -------- | ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `homeDomain`       | `MaybeRefOrGetter<string>`                                        | Yes      | —                        | The anchor's home domain, such as `"testanchor.stellar.org"`.                                        |
| `account`          | `MaybeRefOrGetter<string \| null \| undefined>`                   | Yes      | Connected wallet address | The account to sign in. The wallet must be able to sign for it.                                      |
| `memo`             | `MaybeRefOrGetter<string \| undefined>`                           | Yes      | —                        | A memo that identifies a sub-account of a shared account, per SEP-10.                                |
| `clientDomain`     | `MaybeRefOrGetter<string \| undefined>`                           | Yes      | —                        | Your app's domain, for client attribution. Needs `signClientDomain`.                                 |
| `signClientDomain` | `(xdr: string, networkPassphrase: string) => Promise<string>`     | No       | —                        | Adds your client domain's signature. Call your own server from it. A plain function, not a ref.      |
| `persist`          | `MaybeRefOrGetter<boolean>`                                       | Yes      | `false`                  | Save the token so it survives a reload. See [Where the token is stored](#where-the-token-is-stored). |
| `storage`          | `MaybeRefOrGetter<"local" \| "session" \| SessionStorageAdapter>` | Yes      | `"local"`                | Where to save the token when `persist` is on.                                                        |

Reactive options accept a plain value, a `ref`, or a getter. `authenticate()` reads their current values each time it runs.

For the client domain server route, and why the client domain's secret key must never be in the app, see the [React `useSep10Auth`](../hooks/use-sep10-auth.md#the-server-route-that-signs-for-your-client-domain) page.

## Return Value

Every return value except the three functions is a read-only `ComputedRef`.

| Property        | Type                                | Description                                                                       |
| --------------- | ----------------------------------- | --------------------------------------------------------------------------------- |
| `token`         | `ComputedRef<string \| null>`       | The JWT for the current home domain, account and network, or `null`.              |
| `expiresAt`     | `ComputedRef<Date \| null>`         | The token's `exp` claim.                                                          |
| `authenticated` | `ComputedRef<boolean>`              | `true` while there is a token that has not expired.                               |
| `loading`       | `ComputedRef<boolean>`              | `true` while `authenticate()` runs, and while a saved token is read from storage. |
| `error`         | `ComputedRef<StellarError \| null>` | The latest `authenticate()` failure, cleared by the next call and by `logout()`.  |
| `authenticate`  | `() => Promise<string>`             | Runs the sign-in. Resolves with the token; rejects with a `StellarError`.         |
| `logout`        | `() => void`                        | Forgets the token and removes the current account's saved copy.                   |
| `reset`         | `() => void`                        | The same as `logout`.                                                             |

## Where the token is stored

By default the token lives only in memory, inside the composable. It is gone when the page reloads or the component unmounts. Nothing is written to `localStorage`.

The token is tied to the home domain, account and network it was issued for. Changing any of them, including disconnecting the wallet, hides it at once, so one account's token is never shown for another.

With `persist: true` the token is saved under a key made of the home domain, account and network, in `storage`: `localStorage` (`"local"`), `sessionStorage` (`"session"`), or your own `SessionStorageAdapter`. When the same account comes back, its saved token is loaded. An expired saved token is removed when it is read, and `authenticated` turns `false` at the expiry time on its own.

The token lets anyone who holds it act as the user at the anchor until it expires. Any script on your origin can read `localStorage` and `sessionStorage`, including one injected through an XSS bug. Turn on `persist` only with a strict Content Security Policy, and prefer `"session"`.

## Example: Sign In to an Anchor

```vue
<script setup lang="ts">
import { useSep10Auth } from "@use-stellar/vue"

const { authenticate, logout, authenticated, expiresAt, loading, error } = useSep10Auth({
  homeDomain: "testanchor.stellar.org",
  persist: true,
  storage: "session",
})

async function signIn() {
  try {
    await authenticate()
  } catch {
    // `error` holds the StellarError; it is shown below.
  }
}
</script>

<template>
  <div>
    <template v-if="authenticated">
      <p>Signed in until {{ expiresAt?.toLocaleTimeString() ?? "the anchor ends the session" }}.</p>
      <button @click="logout">Sign out</button>
    </template>

    <button v-else :disabled="loading" @click="signIn">
      {{ loading ? "Signing in..." : "Sign in to the anchor" }}
    </button>

    <p v-if="error?.code === 'WALLET_REQUEST_REJECTED'">You declined the request in your wallet.</p>
    <p v-else-if="error">{{ error.message }}</p>
  </div>
</template>
```

## Error Handling

`authenticate()` rejects, and `error` is set, with one of these codes:

| Code                      | Cause                                                                                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `WALLET_NOT_CONNECTED`    | No wallet is connected.                                                                                                                                                                          |
| `WRONG_NETWORK`           | The wallet is on a different network than the runtime.                                                                                                                                           |
| `VALIDATION_ERROR`        | `clientDomain` without `signClientDomain`; an empty home domain; a `stellar.toml` with no `WEB_AUTH_ENDPOINT`, no `SIGNING_KEY` or an invalid one; or an `http://` home domain on mainnet.       |
| `SEP10_VALIDATION_FAILED` | The challenge is missing, malformed, not signed by the anchor, for another account, or expired while the wallet was open; the anchor refused the signed challenge; or `signClientDomain` failed. |
| `WALLET_REQUEST_REJECTED` | The user declined to sign.                                                                                                                                                                       |
| `SIGNING_FAILED`          | The wallet could not sign.                                                                                                                                                                       |
| `NETWORK_ERROR`           | The anchor could not be reached, or `stellar.toml` took more than 10 seconds.                                                                                                                    |
| `ACCOUNT_NOT_FOUND`       | The anchor's `stellar.toml` returned 404.                                                                                                                                                        |
| `UNKNOWN`                 | The anchor answered without a token.                                                                                                                                                             |

When the browser is offline, `authenticate()` rejects with `NETWORK_ERROR` before any request. In that case `error` is not set, so catch the rejection.

Do not retry `SEP10_VALIDATION_FAILED` automatically. A challenge that fails validation may be forged.

```ts
import { useSep10Auth } from "@use-stellar/vue"

const auth = useSep10Auth({ homeDomain: "testanchor.stellar.org" })

try {
  await auth.authenticate()
} catch {
  if (auth.error.value?.code === "SEP10_VALIDATION_FAILED") {
    // Show the error; let the user decide whether to try again
  }
}
```

## Server Rendering and Unmounting

- **Server rendering:** nothing is fetched until `authenticate()` runs, so the composable is safe in `setup()` on the server. With `persist` on, the saved token is read from storage once it is available; `localStorage` and `sessionStorage` do not exist on the server, so the server renders signed out.
- **Unmounting:** when the component or effect scope is disposed, a sign-in still in flight finishes but does not update the refs or save the token. The expiry timer is cleared. A token saved with `persist` stays in storage for the next mount.

## Testing

```ts
import { createStellarTestHarness } from "@use-stellar/vue/test-utils"
import { useSep10Auth } from "@use-stellar/vue"

const harness = createStellarTestHarness({ network: "testnet" })

const result = harness.run(() => useSep10Auth({ homeDomain: "testanchor.stellar.org" }))

// Set up a connected test wallet and mock fetch, then
// call await result.authenticate() and assert on result.token.value.

harness.dispose()
```

See also [`useAnchor`](./use-anchor.md), which reads the same `stellar.toml`.
