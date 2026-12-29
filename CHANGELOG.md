# Changelog

All notable changes to use-stellar will be documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

### Changed

- **React Native test-utils support RNTL 14.** `renderWithStellar` and
  `renderHookWithStellar` now return whatever your
  `@testing-library/react-native` returns: the render result on RNTL 12 and 13,
  a Promise of it on RNTL 14 (React 19, React Native 0.78+). Write
  `await renderWithStellar(...)`, which works on all three. `act` is re-exported
  from RNTL instead of `react-test-renderer`, and `react-test-renderer` is no
  longer an optional peer dependency: install the renderer your RNTL version
  needs (`test-renderer` for RNTL 14). The adapter is now tested on React 19,
  React Native 0.89, Metro 0.88 and RNTL 14, and CI still runs it on React 18,
  React Native 0.73 and RNTL 12. (#766)

- **Size budgets measure what an app ships.** `use-stellar` adds two
  tree-shaken budgets: `StellarProvider` alone (11.5 kB, limit 12 kB) and a
  typical app importing `StellarProvider`, `useWallet`, `useBalance` and
  `useSendPayment` (18 kB, limit 18.5 kB). The whole-API bundles stay at
  their limits as regression guards; the old 28 kB target for the whole API
  predates most of it and cannot be met without removing exports. (#603)

- **Svelte: ESM only, built with `svelte-package`.** The package ships
  `*.svelte.js` rune modules for the app's Svelte compiler, as Svelte libraries
  do, and drops the CommonJS build and the `createStellarSvelte` placeholder.
  `svelte` 5.40 or later is now a peer dependency. Tests moved from Jest to
  Vitest so runes compile.
- Vue: `useManagerOffer` is deprecated. It is a misspelt alias of
  `useManageOffer` (the same function) and will be removed in a future major
  version; use `useManageOffer` (#604).
- **Tested on React 18 and 19.** CI runs the core suite on both. The demo
  moves to Next 16 and React 19, and linting moves to ESLint 10 with a flat
  `eslint.config.js` (#658, #681).
- **`tx_too_late` now maps to `TX_EXPIRED` (public error code change).** An
  expired transaction can never succeed, so it is no longer reported as
  `TX_TIMEOUT` (which means "outcome unknown, keep polling") and write hooks no
  longer set `status: "pending"` for it. `TX_TIMEOUT` remains for HTTP 504 and
  Soroban polling timeouts.
- **`@use-stellar/vue` (breaking).** `StellarRuntime.wallet` is now a reactive,
  frozen snapshot typed `Readonly<WalletState>`: templates and `computed`s that
  read it update on connect and disconnect. Change it only through `setWallet`,
  which now returns the stored snapshot and takes `{ preserveWatchAddress }`.
  `setWalletAddress` selects a watch address without changing the signer.
- **`@stellar/stellar-sdk` upgraded from 12.3 to 15.1** in `use-stellar` and
  `@use-stellar/vue`, adding Protocol 23–26 XDR support. Each package resolves
  to a single SDK version. The hook API is unchanged, with one fix:
  `useAsset`'s `supply` and `numAccounts` now come from the fields Horizon
  still returns (`balances`, `accounts` and the claimable balance, pool and
  contract amounts). Horizon no longer sends `amount` and `num_accounts`, so
  these values had been undefined. If your own code imports `SorobanRpc` from
  the SDK, switch to `rpc`, because SDK 13 removed the alias. Node 20 or later
  is still supported.
- **`@stellar/stellar-sdk` 17.5 and Node 22.12 (breaking).** `use-stellar`,
  `@use-stellar/vue`, `@use-stellar/svelte` and `@use-stellar/react-native`
  move from SDK 15 to 17.5, which brings Protocol 26–30 XDR. Node 22.12 or
  later is required, as SDK 17 requires it; CI runs on Node 22.12 and 24.
  The hook API is unchanged. If your own code uses SDK objects that the hooks
  return or accept, migrate it as SDK 17 asks:
  - Bytes are `Uint8Array`, not `Buffer`: a transaction hash, a signature,
    a decoded text memo and a `manageData` value. Wrap them in `Buffer.from()`
    where you need `toString("hex")` or `"base64"`.
  - XDR unions carry a `.type` string instead of `switch()`, getters are
    properties, and named byte types need `.toBytes()`.
  - `toXdr` / `fromXdr` replace the deprecated `toXDR` / `fromXDR`.
  - A muxed (M) account can no longer be the source of a Soroban call; the
    library rejects one with a clear error before simulation.
  - React Native: payment streaming keeps working. SDK 17 streams through the
    `eventsource` package, which React Native's `fetch` cannot drive, so on
    React Native the stream now opens with the global `EventSource` from
    `@use-stellar/react-native/polyfills` (`react-native-sse`). The `Buffer`
    polyfill is still installed for WalletConnect. (#739)
- **Trezor: Connect 9 and 10.** The adapter now sends each version the request
  it accepts. Connect 10 gets the transaction as XDR on the public network and
  testnet, which covers every operation the firmware signs, Soroban included.
  Connect 9 (and Connect 10 on other networks) gets Trezor's parsed form.
  Before this change the adapter sent a request neither version accepted.
  `configureTrezorAdapter` takes `appName`, which Connect 10 requires and
  which defaults to the host name of `appUrl`, and `appIcon`. The peer range
  is `^9.0.0 || ^10.0.0`. (#744)

### Added

- **Svelte balance and account reads.** `@use-stellar/svelte` exports
  `useBalance`, `useAccount` and `useAccountExists`. Options are a value or
  a getter, so they follow `$state`, and the address defaults to the
  connected wallet. All three share one request and cache entry per
  address, and errors are `StellarError`s with the React codes. An unfunded
  address is `exists: false`, not an error. (#465)
- **`useWallet` for Vue.** `@use-stellar/vue` exports `useWallet`, which
  connects, disconnects and lists the installed wallets, and writes through
  the runtime so every composable follows the connection. It runs the same
  core connection controller as the React provider. The runtime gains
  `connect`, `disconnect` and the resolved `autoConnect` settings; with
  `autoConnect` enabled, a connect now saves the session the next page load
  restores, and a disconnect removes it. While connected, account and
  network changes made in the wallet are followed. (#474)
- **Muxed contract (W) addresses (CAP-67).** `useSendPayment` pays a W
  address through the asset's Stellar Asset Contract, and `useTokenTransfer`
  accepts one as `to`. `useContractEvents` reports the muxed recipient of SAC
  `transfer` and `mint` events as `muxedTo`. New helpers:
  `isValidMuxedContractAddress`, `parseMuxedContractAddress`,
  `toMuxedContractAddress` and `baseContractAddress`. (#740)
- **`authSigners` for Soroban writes.** `invoke` signs an auth entry for a
  contract account (ML-DSA, passkey or HSM-backed) with a signer you supply,
  writes the signature as given whatever its size, and re-simulates. (#741)
- **Ledger timing helpers for CAP-88.** `ledgerCloseTimeMs` reads a ledger's
  millisecond close time when the network provides one, and `estimateLedgers`
  turns a duration into a ledger count, so expiries stay right when ledgers
  close faster than every 5 seconds. Default approval and auth-entry expiries
  use it. (#742)
- **Regulated assets.** `useAsset` returns `flags.authClawbackEnabled`, and
  issued-asset balances carry `authorized`, `authorizedToMaintainLiabilities`
  and `clawbackEnabled`. A payment from a frozen trustline fails with
  `AUTHORIZATION_REQUIRED` before the wallet opens. (#743)

- **Svelte: the first runes.** `@use-stellar/svelte` now has a runtime
  context (`setStellarContext`, `getStellarRuntime`, `createStellarRuntime`)
  with reactive network and wallet state, an internal query adapter over core's
  `QueryObserver`, `useWallet` with silent session restore, `useSendPayment`,
  `useAddTrustline`, `usePathPayment`, `useSorobanContract` and
  `useContractEvents`. Nothing touches the network or a wallet during
  server rendering, and each `setStellarContext` call gets its own runtime, so
  SvelteKit requests never share state. (#463, #464, #467, #468, #469, #470)
- **Core: `createWalletConnectionController` and `detectPlatform` from
  `use-stellar/core`**, so adapters reuse the React provider's wallet state
  machine instead of copying it.
- **Vue: write composables.** `useSetOptions`, `useManageData`,
  `useFeeBump`, `useCreateClaimableBalance`, `useClaimClaimableBalance` and
  `useAccountMerge`, with the same names, options and results as the React
  hooks, each with a parity row. (#699)
- **`useSubmitOperations`.** Sends 1 to 100 SDK operations in one
  transaction with one signature, with the same checks as `useSendPayment`.
  When one operation fails, the error carries `operationIndex` and
  `operationCode`. `submitOperations` is the framework-neutral action. (#592)
- **`useSorobanRestore`.** Restores archived contract data from the
  `RESTORE_PREAMBLE_REQUIRED` error `useSorobanWrite` throws, as its own signed
  transaction, never automatically; then call `invoke()` again.
  `restoreContractData` shares signing, sending and polling with
  `invokeContract`. (#591)
- **`useToken`.** Reads a SEP-41 token's balance, raw as a bigint and
  formatted with the token's decimals without floating point, and its name,
  symbol and decimals, cached longer than the balance. `transfer`, `approve`
  and `allowance` go through `invokeContract`; a transfer refreshes the
  balances of the sender and the recipient. A contract that is not a token
  gives a `SIMULATION_FAILED` error that says so. `formatTokenAmount` and
  `parseTokenAmount` are exported; an amount with more decimal places than the
  token is rejected, not rounded. (#593)
- **`useTradeAggregations`.** OHLCV buckets from Horizon's
  `/trade_aggregations` for price charts, following every page. Only the
  resolutions Horizon supports type-check. The range is rounded out to whole
  buckets, so passing `new Date()` on every render does not start a new
  request. (#594)
- **Trezor: choose the account.** `configureTrezorAdapter({ accountIndex })`
  connects with `m/44'/148'/{accountIndex}'` (default `0`). Signing stays on
  the account that was connected even if the index changes later, and the
  derived address is checked against the signer before the device signs
  (#598).
- **SvelteKit demo** (`packages/svelte-demo`): Freighter connect, balances,
  payment history and send payment on testnet, built in CI. Until the Svelte
  adapter's runes API lands (#463–#470) it wires `use-stellar/core` directly
  (#471).
- **Vue: `useOperations`, `useContractData`, `useResolveRecipient` and
  `useSignMessage`**, with the same cache keys and error codes as the React
  hooks. Message signing now lives in a framework-neutral `signMessage` action
  in `use-stellar/core`, which the React hook also uses (#700).
- **Message signing.** `useSignMessage` signs a SEP-53 message with the
  wallet (Freighter supported; other wallets give `WALLET_UNSUPPORTED`), and
  `verifyMessage` checks a signature with no wallet or network, so it runs on
  a server. `WalletAdapter` gains an optional `signMessage` (#589).
- **`useSetOptions`** adds, updates and removes signers and sets thresholds,
  the master weight and the home domain. A change that would leave the account
  unable to reach its high threshold is refused before the wallet opens unless
  `allowLockout: true` (#588).
- **`useClaimClaimableBalance`** claims one balance or up to 100 in one
  transaction. A missing trustline is `NO_TRUSTLINE`, before signing (#575).
- **Liquidity pool share trustlines.** `useAddTrustline` accepts
  `{ pool: { assetA, assetB } }` in either order, and `getLiquidityPoolId`
  returns the pool id. Existing `{ asset }` calls are unchanged (#582).
- **`useFeeBump`** wraps a signed transaction in a fee bump paid by the
  connected wallet and returns the outer and inner hashes. A rate below the
  inner transaction's or the network minimum, and unsigned or malformed XDR,
  are refused before signing (#578).
- **`useManageData`** sets, updates and removes account data entries, with the
  64-byte limits counted in UTF-8 bytes. `useAccount().account.data` now
  returns decoded values (#580).
- **`useResolveRecipient`** resolves G, M and federated addresses, returning
  the federation memo in the form `useSendPayment` takes; stale answers never
  replace newer input (#584).
- **Contract calls that need another account to sign.** `useSorobanWrite`
  signs other accounts' authorization entries through a `signAuthEntry`
  callback or the wallet, and names any missing signer in `SIGNING_FAILED`
  (`err.missingSigners`). Calls without extra signers are unchanged (#590).
- **`useOperations`** lists every operation of an account or a transaction,
  normalized into a typed union; unknown types pass through as `"unknown"`
  with the raw record (#581).
- **`useAvailableWallets`** lists the wallets this device can connect, checking
  each one independently with its own timeout. No wallet calls on the server
  (#574). `freighterAdapter.isAvailable()` now returns `false` instead of
  throwing when Freighter is missing.
- **`useCreateClaimableBalance`** creates a claimable balance for 1–10
  claimants with unconditional, before or after conditions, and returns its
  `balanceId` (#577).
- **`useAccountMerge`** merges an account into another and returns
  `closedAccount`. Trustlines, offers, data entries, extra signers and
  sponsorships are refused before signing; `getAccountMergeBlockers` lists them
  (#573).
- **`useRemoveTrustline`** removes an empty trustline. A non-zero balance or
  open offers are refused before the wallet is asked to sign; a missing
  trustline is `NO_TRUSTLINE` (#583).
- **`useSep12`** reads a customer's KYC status (SEP-12) and submits or deletes
  their details, as multipart when a file is attached. Submitted values never
  reach the cache, storage, logs or `error.raw` (#585).
- **`useSep38Quote`** gets indicative prices and firm quotes (SEP-38), with
  `expiresAt` and `expired`. `useAnchor` now returns `quoteServer` (#587).
- **`useContractData` and `getContractData`** read one contract storage
  entry (persistent or temporary) with its `liveUntilLedger`, without calling
  a contract method. A missing entry is `data: null`; components reading the
  same entry share one request (#576).
- **`@use-stellar/react-native/test-utils`** is published. It provides
  `renderWithStellar`, the wallet and network mocks, and
  `installReactNativeMocks()` for `AppState` and `Linking`, and it shares the
  app's `StellarProvider`. `@testing-library/react-native` and
  `react-test-renderer` are optional peer dependencies (#636).
- **Fee options on offers.** `createOffer`, `updateOffer` and `cancelOffer`
  (React and Vue) accept `fee` and `feeMultiplier`; `cancelOffer(offerId,
feeOptions?)` takes them as a second argument.
- **`@use-stellar/react-native` is published by the release workflow**, after
  core. A release stops if any package version differs from the tag, and a
  re-run skips packages already on npm.
- Dependabot (weekly, into `dev`; `@stellar/*` and wallet packages get their
  own pull requests) and CodeQL for JavaScript and TypeScript.
- **SEP-7 payment links.** `createPaymentUri`, `createTransactionUri` and
  `parseStellarUri` build and read `web+stellar:` links with SEP-7 memo types
  (base64 for hash and return memos), `network_passphrase`, `callback` and
  `msg`. Every field is validated both ways, and invalid or hostile links throw
  `VALIDATION_ERROR`. `signStellarUri`, `verifyStellarUriSignature` and
  `verifyStellarUriOrigin` sign links and check the `origin_domain` signature.
  A parsed link always reports `originVerified: false`. See
  `docs/guides/payment-links.md`.
- Demo pages for Friendbot, account creation, trustlines, the order book,
  offers and swaps.
- **`@use-stellar/vue`: `useAccount` and `useFederationLookup`.** They use the
  same query keys and core fetchers as the React hooks, so `useAccount` and
  `useBalance` on one address share a request. Federation lookup has no
  wallet-address default, as in React.

- **LOBSTR wallet.** `connect("lobstr")` now connects through WalletConnect
  instead of failing with `WALLET_UNSUPPORTED`. Configure it once with
  `configureLobstrAdapter({ projectId })` (React Native:
  `configureReactNativeLobstrAdapter`, which opens the LOBSTR app with its
  deep link). Without a project ID the error says how to configure one.
  `createLobstrAdapter`, `lobstrAdapter` and `getLobstrDeepLink` are exported.
- Native tests for `useFeeStats`, `useCreateAccount` and `useFriendBot` in
  `@use-stellar/react-native`.

### Fixed

- **`useAccountExists` no longer corrupts the shared account cache.** In
  React and Vue it stored `{ exists, reason }` under the same `accountKey` as
  `useBalance` and `useAccount`, so a balance read of an address that
  `useAccountExists` had just checked returned `balance: null` and no
  balances (and the reverse order returned `exists: null`). It now reads the
  shared `fetchAccount` entry and maps a 404 to `exists: false`,
  `reason: "not_funded"`. Return values and error codes are unchanged. (#753)
- **A pending cache eviction no longer keeps a Node process alive.** The
  query store's `gcTime` timer is unref'd, so SSR servers and single-file
  Jest runs exit instead of waiting up to 5 minutes for it.

- **Tooling: `pnpm check:docs` runs on Windows.** It spawned `npx.cmd`, which
  Node refuses without a shell since the CVE-2024-27980 fix, and reported only
  "tsc failed". It now runs TypeScript's own entry with the current Node, and a
  spawn failure prints its reason. (#702)
- **React Native: `useAccountMerge`, `useCreateClaimableBalance` and
  `useCreateAccount` work.** They rejected every call with "SSR not supported"
  because they checked `isBrowser()`, which is false on React Native. The check
  now lives in the core actions as `canSignTransactions()`, like `sendPayment`:
  browsers and React Native submit, and a server render gets a typed
  `VALIDATION_ERROR` on `error` instead of a bare `Error`. The Vue
  `useAccountMerge` and `useCreateClaimableBalance` drop the same gate. (#735)
- **Core: address and contract ID validation checks the checksum.**
  `isValidStellarAddress` and `isValidContractId` used regexes, so an address
  with one mistyped character, or with `0`, `1`, `8` or `9` (not in the base32
  alphabet), passed and only failed later at Horizon or in the wallet. Both now
  use the SDK's StrKey validators and return `false` for non-string input.
  (#531)
- **Liquidity pool deposit without the share trustline.** `depositLiquidity`
  and `useLiquidityPool`'s deposit now refuse with `NO_TRUSTLINE` before the
  wallet opens, using the account record already loaded for the sequence
  number, instead of asking for a signature on a transaction that can only
  fail. (#701)
- **`useSorobanWrite` on React Native.** `invoke()` rejected every call on
  native because it required a browser `window`; it now accepts React Native,
  like the payment hooks. Its offline check also works when no query hook is
  mounted, because the hook keeps the connectivity signal attached. (#504)
- **`usePaymentHistory` cursor change.** Changing `cursor` now starts a fresh
  list, instead of mixing pages from the old and new windows. (#506)
- **Website: error code and wallet list.** The landing page's error-handling
  example checked the internal `wallet_unavailable` code, which hooks never
  return; it now checks `WALLET_NOT_INSTALLED`. LOBSTR is listed, and the
  wallet count is computed from the list. (#595)
- `react` is now an optional peer dependency of `use-stellar`, so installing
  `@use-stellar/vue` or `@use-stellar/svelte` no longer pulls React into the
  app. The React hooks entry still needs React 18 or later (#602).
- The HOT and xBull adapters retry their wallet code after a failed import,
  instead of replaying the same error until the page is reloaded (#610).
- **`MEMO_REQUIRED` is raised.** The SDK's `AccountRequiresMemoError`
  (SEP-29) used to arrive as `UNKNOWN`. It now maps to `MEMO_REQUIRED`, naming
  the account that needs the memo, before anything is submitted (#655).
- **Liquidity pool deposits and withdrawals** now throw `WRONG_NETWORK`
  before the wallet opens when it is on another network, keep the hash on a
  504 (`TX_TIMEOUT`, with a `pending` result in React and Vue), and work in
  React Native, where they used to fail with `VALIDATION_ERROR`.
- **Mounted hooks now refetch when their data is invalidated.** After a send,
  trustline change or offer, a mounted `useBalance`, `useAccount`,
  `usePayments` and the like reload at once (keeping the old value on screen
  while they do) instead of waiting for focus, a poll or `refetch()`. Two
  hooks on one key still make one request; unmounted entries only become
  stale. Applies to React, React Native and Vue.
- **Docs examples that did not compile**: wrong field names (`asset.code` on
  pool shares, `parsed.xdr`, `sendPayment`), errors read from `.name`
  instead of `.code`, a `useSendPayment` API that does not exist,
  `onUnmatchedResult` typed as a string, AsyncStorage v3's `multiRemove`, and
  three hook pages whose code block was never closed. `pnpm check:docs` now
  compiles every example in CI.
- **Payments and transaction history skipped a record at every page
  boundary.** `fetchPaymentsPage` and `fetchTransactionHistoryPage` fetch
  `limit + 1` records and hide the extra one, but `next()` followed Horizon's
  link, which starts after the hidden record. Both now page from the last
  record shown, as trades and offers already did. This affects `usePayments`,
  `usePaymentHistory` and `useTransactionHistory` in React, React Native and Vue.
- **`fetchPrev` showed the previous page in reverse order** in `usePayments`,
  `usePaymentHistory`, `useTransactionHistory`, `useTrades` and `useOffers`,
  and over-fetching dropped the wrong record. Horizon answers a `prev` link in
  the inverted order. One helper, `turnPage` in `queries/pagination.ts`, now
  restores the order and keeps the paging direction for every hook in React,
  React Native and Vue, so next → prev → next shows the same pages.

### Removed

- **`@use-stellar/vue` (breaking).** `VueQueryStore` and its `QueryStoreConfig`,
  `QueryEntry` and `RunOptions` types are removed from the package index. No
  composable used them; they all read the core `QueryStore` on
  `runtime.queryStore`. The internal `horizon.ts` helpers and their smaller
  error-code set are gone too: errors use core's classification, so codes match
  React. The `StellarNetwork`, `NetworkConfig`, `Asset`, `Balance` and
  `NETWORK_CONFIGS` exports now come from `use-stellar/core`. The Vue bundle
  shrank (CJS 3.72 kB to 3.13 kB, ESM 3.51 kB to 2.95 kB, brotlied).

## [0.2.3] — 2026-11-12

### Added

- `createWalletConnectAdapter` is exported from `use-stellar/core`, so
  non-React apps (Vue, Nuxt) can create a WalletConnect adapter.
- **`@use-stellar/vue` (first release).** Vue 3 composables and a Nuxt
  module, built on `use-stellar/core`: `useBalance`, `useClaimableBalance`,
  `usePayments`, `usePaymentHistory`, `useSorobanContract`,
  `useContractEvents`, `useSendPayment`, `useAddTrustline`,
  `usePathPayment`, and a test harness. `use-stellar` is a peer dependency
  and is no longer bundled into the package. There is no `useWallet`
  composable yet; the README shows how to connect through a core adapter.

### Changed

- README: the xBull, Rabet, HOT Wallet and Trezor wallets (with Trezor's
  setup), the `transactionTimeout` and `platform` provider props,
  `canAutoConnect(network)`, and the React Native and Vue packages.

## [0.2.2] — 2026-11-12

### Added

- **`transactionTimeout` provider prop** — how long (seconds) a transaction
  built by the write hooks stays valid. Defaults to 30, as before. The clock
  starts before the wallet is asked to sign, so it has to cover signing.
- **`platform` provider prop** — declare the platform instead of detecting it.
  Adapter packages use it: React Native defines a global `window`, so detection
  alone mistook a native app for a browser.
- `NATIVE_PLATFORM`, `createPlatformCapabilities`, `detectPlatform` and the
  `PlatformCapabilities` type are exported.
- A top-level `react-native` field, so Metro resolves the native entry even
  without package `exports` support (the default before React Native 0.79).
- `canAutoConnect(network)` receives the network being connected to, so an
  adapter with per-network approvals can answer for it. WalletConnect uses it:
  a session approved for mainnet no longer counts as a silent testnet reconnect.

### Fixed

- **Trezor signing never worked.** It called `Transaction.fromXDR`, which does
  not exist in the Stellar SDK, and attached Trezor's hex signature as if it
  were base64. It now parses with `TransactionBuilder.fromXDR`, converts the
  signature, and attaches it to the signing account — which verifies it, so a
  signature from another key or over another transaction is rejected.
- Trezor checks the network before asking the device for an address, so an
  unsupported network no longer costs a confirmation on the device first, and
  its error mapping is no longer case-sensitive ("Bridge is not running" is
  now recognised as unavailable).
- Browser wallets (Freighter, Albedo, xBull, Rabet, HOT, Trezor) are registered
  by the web entry only, as before: one of the wallet merges had moved them
  into the shared registry, which pulled them into the React Native and
  React-free builds.
- `@hot-wallet/sdk`, `@trezor/connect` and `@creit.tech/xbull-wallet-connect`
  are optional peer dependencies and kept out of the bundle, like the other
  wallet SDKs.
- Repaired the build after concurrent merges: a missing `export {` in
  `use-stellar/core`, a duplicated `WalletType` and duplicate registry keys, an
  invalid `packages/vue/package.json`, and two Vue files with two versions of
  their code spliced together.

### Changed

- The bundle-size budget for the main entry is 28 kB (was 26 kB), for the HOT,
  Trezor, xBull and Rabet wallet adapters and the path-payment action.

### `@use-stellar/vue`

- `useSorobanContract` runs on the shared query layer like the other
  composables, instead of a second, Vue-only cache.
- Inputs that change in the same tick produce one query for the final
  combination, not an extra request for the half-updated one in between.
- `useBalance` accepts `maxRetries`, as the React hook does.

### `@use-stellar/react-native` (first release)

- `use-stellar` is a peer dependency, so an app and this package share one copy
  of core (one provider, one wallet registry).
- The `./polyfills` entry is actually built, resolves under every Metro
  configuration, and is no longer tree-shaken away. It installs a working
  `URL` / `URLSearchParams` (React Native's own throws "not implemented") and
  checks `TextEncoder` and `TextDecoder` separately.
- Optional native modules (NetInfo, AsyncStorage, WalletConnect) are loaded the
  way Metro can see them. They were being compiled to a form Metro does not
  follow, so they silently fell back to "always online" and in-memory storage.
  A Metro bundle test now checks this in CI.
- Importing the package no longer crashes when AsyncStorage is missing or not
  linked.
- `autoConnect` sessions are persisted through AsyncStorage (or the `storage`
  prop); the storage was resolved but never used.
- The provider declares the native platform and defaults to a 300-second
  transaction validity, for signing that switches to a wallet app and back.
- AppState and NetInfo listeners are attached with the first subscriber and
  removed with the last; every remount used to leak one of each. NetInfo's
  "not yet known" state is no longer treated as offline.
- WalletConnect: registered before child effects run (so a stored session is
  restored), keyed on the project id rather than re-registered every render,
  and `@walletconnect/react-native-compat` is optional.
- Deep links are parsed without `URLSearchParams`, keep `+` in base64 XDR,
  reject malformed XDR, and hand results nobody is waiting for (the app was
  killed while the user was in the wallet) to `onUnmatchedResult`. The
  duplicate `persistSession` / `restoreSession` / `clearSession` helpers, which
  kept a second session record, are removed; `autoConnect` does that job.
- `assertStellarRuntime`, `checkStellarRuntime` and
  `createReactNativeWalletConnectAdapter` are exported.
- README, test-harness docs and the Expo example corrected (licence, polyfill
  setup, WalletConnect, session storage).

## [0.2.1] — 2026-10-11

First published release of the 0.2 line — `0.2.0` was tagged but never reached
npm. Everything listed under 0.2.0 below ships in this version.

### Changed

- The package's `repository`, `homepage` and `bugs` URLs, and the README links,
  now point at `RaceeyXo/use-stellar`, the repository releases are built from.

## [0.2.0] — 2026-10-11

### Breaking

- **Wallet SDKs are externalized and made optional peer dependencies.**
  `@stellar/freighter-api` and `@albedo-link/intent` are no longer bundled into
  `dist` or installed as dependencies of every consumer. Install only the SDK
  for the wallet you use (`npm install @stellar/freighter-api` or
  `npm install @albedo-link/intent`). A consumer who only uses Freighter
  installs only Freighter, and gets no warning about Albedo.
- Connecting to a wallet whose SDK is not installed now throws a
  `WalletAdapterError("wallet_unavailable", ...)` naming the package to install,
  instead of an unhandled module-resolution rejection or a raw bundler error.
- Removed the never-imported `@lobstrco/signer-extension-api` dependency.
- Removed the (private, non-shipping) root package's runtime dependency on
  `@albedo-link/intent`.
- Node.js 20 is now the minimum supported version (`engines.node`).

### Added

- **`use-stellar/core`** — a React-free entry exposing the query fetchers
  (`fetchAccount`, `fetchAccountExists`, `fetchAsset`, `fetchClaimableBalance`,
  `fetchTransaction`, `fetchFederationLookup`), the cache primitives
  (`QueryStore`, `createQueryObserver`), typed errors and utilities. Callable
  from Server Components, route handlers, scripts and other frameworks.
- **Pluggable wallets** — `registerWalletAdapter`, `getWalletAdapter`,
  `getWalletAdapters`, `hasWalletAdapter` and the `WalletAdapter` contract, so
  an app or wallet vendor can add a wallet without a change to this package.
- **Albedo** is wired into the registry: `connect("albedo")`.
- **WalletConnect** — `createWalletConnectAdapter`, with
  `@walletconnect/sign-client` as an optional peer dependency.
- **Session restore** — the `autoConnect` provider prop and
  `useWallet().restoredWallet`. Reconnects silently when the wallet allows it
  and never raises an approval dialog on page load.
- **Wallet change events** — account and network switches made inside the
  wallet update `useWallet` with no user action.
- `useStreamPayments` — live payments over Horizon Server-Sent Events, with
  reconnect and cursor resume.
- `useContractEvents` — poll Soroban contract events with cursor-based
  pagination, topic filters, a bounded buffer, and a distinct
  `LEDGER_OUT_OF_RETENTION` error when a start ledger predates the RPC's
  retention window.
- `useFederationLookup`, `useAnchor`, `useSep10Auth`, `useCreateAccount`,
  `useFeeStats`, `useOrderbook`, `useOffers`, `useManageOffer`, `useTrades`,
  `usePaymentHistory`, `useTransactionHistory`, `usePaymentPaths`,
  `usePathPayment`, `useAddTrustline`, `useAccountExists`, `useSorobanWrite`.
- **Offline handling** — `onlineManager`. Queries pause while offline and keep
  cached data on screen; stale queries refetch once on reconnect. Write hooks
  fail fast with `NETWORK_ERROR` before anything is built or signed.
- **Focus handling** — `focusManager`. Polling pauses in a hidden tab.
- Custom network passphrase support — `StellarNetwork` now includes
  `"futurenet"` and `"custom"`, `NetworkConfig` carries `networkPassphrase`, and
  `CustomNetworkConfig` accepts one. `NETWORK_PASSPHRASES` and
  `getNetworkPassphrase()` are exported.
- Custom Horizon URLs are honored by every Horizon hook, including local HTTP
  nodes.
- Fee strategy — `fee` and `feeMultiplier` options on `useSendPayment`,
  `useAddTrustline`, and `usePathPayment`, with `DEFAULT_FEE_MULTIPLIER`
  exported.
- Typed wallet adapter, payment, asset, trustline, and Soroban simulation error
  codes, including `DESTINATION_NOT_FOUND`, `SEQUENCE_MISMATCH`, `FEE_TOO_LOW`,
  `MEMO_REQUIRED`, `TX_TIMEOUT` and `LEDGER_OUT_OF_RETENTION`.
- A `react-native` export condition, and `react-dom` is now an optional peer,
  so the package can be consumed from React Native.
- TypeScript projects on the legacy `moduleResolution: "node"` setting can now
  resolve `use-stellar/core` (via `typesVersions`).

### Fixed

- **Freighter and Albedo were missing from production webpack / Next.js
  builds.** The package was marked side-effect free while the built-in wallets
  are registered by the entry module, so bundlers dropped the registration and
  `connect()` failed with `Unknown wallet type "freighter"` — in production
  builds only. The entry files are now declared as having side effects.
- **`connect` changed identity on every wallet state update**, so an effect
  depending on it (`useEffect(() => { connect() }, [connect])`) re-fired after
  every connection and prompted the wallet in a loop.
- **Read hooks never resolved under `<React.StrictMode>`.** The query observer
  was created during render and could not be revived after StrictMode's
  simulated unmount, leaving hooks at `loading: true` and leaking a store
  subscription. The observer now lives in an effect; render is pure, so a
  server render no longer starts Horizon requests either.
- **Rate-limit retries were silently disabled** for `useAccount`, `useAsset`,
  `usePayments`, `useTransactionHistory`, `useTrades`, `useTransaction` and
  `usePaymentPaths`: a normalized 429 no longer carried its status, so it was
  never retried and `maxRetries` did nothing.
- A read hook kept calling a stale `queryFn` when an input that is not part of
  its cache key changed (for example `useTransaction`'s `watch`).
- After going offline with every query unmounted, the app stayed "offline"
  forever: queries never fetched and write hooks kept rejecting.
- `useStreamPayments` opened a second stream on every reconnect without closing
  the first, delivering each payment once per stream. It also kept the previous
  account's payments and cursor after the address or network changed.
- **The published files had no `"use client"` directive** (the bundler stripped
  it), so App Router consumers had to add their own boundary. It is now emitted
  on the React entries — and deliberately not on `use-stellar/core`.
- WalletConnect: an approved session is reused instead of pairing again on
  every `connect()`; signing uses the session that approved the account rather
  than the newest one; `disconnect()` closes the session; a session ended from
  the wallet disconnects the app; a failed client initialisation is no longer
  cached until reload.
- `sendPayment` rejected in React Native with "only available in the browser"
  even though the hook's own guard had allowed it.
- The `react-native` entry was missing `useStreamPayments`,
  `createStellarRuntime`, `resolveNetworkConfig` and the wallet-session helpers.
- `usePayments` now extracts real transfers from Soroban `invoke_host_function`
  operations instead of returning blank 0 XLM rows, reports the actual merged
  amount for `account_merge` operations, and filters out unhandled operation
  types instead of returning fabricated zero-amount rows.
- Wallet network mismatch detection now compares provider intent with the
  network reported by every adapter.

### Changed

- The bundle-size budget for the main entry is 26 kB (was 25 kB).

## [0.1.5]

### Added

- `usePayments` hook — paginated payment history for an account
- `useClaimableBalance` hook — claimable balances for an account
- `useWallet` — network-mismatch detection (`isNetworkMismatch`, `walletNetwork`, `refreshWalletNetwork`) and `walletName`
- `useBalance` — configurable polling `interval` option and `lastUpdated` timestamp
- `useBalance`, `useAccount`, `usePayments`, and `useClaimableBalance` now return an `isStale` flag

### Changed

- All hooks now return a typed `StellarError` (with `code` and `message`) via the `error` field, instead of a plain string
- Corrected `packages/core/README.md` to match the actual hook signatures (`useAccount`, `useTransaction`, `useAsset`, `useSorobanContract` had drifted from their documented shapes)
- **Behaviour change:** `useBalance`, `useAccount`, `usePayments`, and `useClaimableBalance` now follow a stale-while-revalidate contract — a failed fetch (e.g. a transient Horizon rate limit while `watch` is polling) no longer clears the previously-fetched data. It only sets `error` and flips the new `isStale` flag to `true`, so consumers can keep rendering the last known-good value instead of nothing. Data is still cleared immediately when the query itself changes (e.g. `address`), since that data belongs to a different account. See [docs/hooks/use-balance.md](docs/hooks/use-balance.md#stale-while-revalidate).

### Fixed

- Removed `useFriendbot` from documentation — it was never implemented

## [0.1.4] and earlier

- useWallet hook with Freighter support
- useBalance hook with watch option
- useAccount hook
- useSendPayment hook
- useTransaction hook
- useNetwork hook
- useAsset hook
- useSorobanContract hook (read-only)
- StellarProvider context
