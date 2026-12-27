// packages/vue/src/plugin.ts

import {
  computed,
  effectScope,
  inject,
  shallowRef,
  watch,
  type App,
  type InjectionKey,
  type Ref,
} from "vue"
import {
  QueryStore,
  createWalletConnectionController,
  detectPlatform,
  getWalletAdapter,
  readWalletSession,
  type QueryConfig,
  type WalletConnectionController,
  type WalletState,
  type WalletType,
} from "use-stellar/core"
import { NETWORK_CONFIGS, type NetworkConfig, type StellarNetwork } from "./types"
import { configureQueryLifecycle } from "./internal/useQuery"

export interface VueQueryConfig extends QueryConfig {
  refetchOnFocus?: boolean
  refetchOnReconnect?: boolean
}

const DEFAULT_TRANSACTION_TIMEOUT = 30

export interface StellarPluginOptions {
  /** Defaults to `"testnet"`. */
  network?: StellarNetwork
  /** Override the built-in Horizon/Soroban endpoints for `network`. Any field left out keeps the default. */
  networkConfig?: Partial<
    Pick<NetworkConfig, "horizonUrl" | "sorobanUrl" | "networkPassphrase" | "friendbotUrl">
  >
  /** Cache configuration shared by every composable. */
  queryConfig?: VueQueryConfig
  /** Initial connected wallet address, primarily for restored client sessions. */
  walletAddress?: string | null
  /** Seconds a built transaction remains valid. Defaults to 30. */
  transactionTimeout?: number
  /**
   * Silently restore a saved session in the browser. Disabled by default.
   * When enabled, `useWallet().connect()` also saves the session it opens.
   */
  autoConnect?: boolean | { enabled?: boolean; storage?: "local" | "session" }
}

/** `autoConnect` with every default filled in. */
export interface ResolvedAutoConnect {
  readonly enabled: boolean
  readonly storage: "local" | "session"
}

export interface StellarRuntime {
  /**
   * The active network. Reactive: a `computed`, `watch` or query key that
   * reads it re-runs after {@link StellarRuntime.switchNetwork}.
   */
  readonly network: StellarNetwork
  /** The resolved endpoints and passphrase for `network`. Reactive, like `network`. */
  readonly networkConfig: NetworkConfig
  /**
   * Moves the running app to another network. Read composables refetch from
   * the new endpoints, write composables sign for it from their next call,
   * and the wallet stays connected: compare passphrases (see `useNetwork`)
   * to warn about a wallet left on the old network.
   */
  switchNetwork: (network: StellarNetwork, config?: StellarPluginOptions["networkConfig"]) => void
  /** One query cache per app, shared by every composable. */
  queryStore: QueryStore
  transactionTimeout: number
  /** The current wallet connection. Read it inside a render or computed to track changes. */
  readonly wallet: Readonly<WalletState>
  /** Replaces the wallet snapshot and resets the optional watch address by default. */
  setWallet: (
    wallet: WalletState,
    options?: { preserveWatchAddress?: boolean }
  ) => Readonly<WalletState>
  /** The address read composables default to when given none. */
  walletAddress: Ref<string | null>
  setWalletAddress: (address: string | null) => void
  /** Session restore and persistence settings, resolved from the plugin's `autoConnect`. */
  readonly autoConnect: ResolvedAutoConnect
  /**
   * Asks a registered wallet to connect (Freighter by default) and stores the
   * full connection, including the wallet's own network, through `setWallet`.
   * A refusal lands on `wallet.error`. When two connects overlap, the last wins.
   */
  connect: (wallet?: WalletType) => Promise<void>
  /** Disconnects the wallet and clears the saved session. */
  disconnect: () => void
}

export const STELLAR_RUNTIME_KEY: InjectionKey<StellarRuntime> = Symbol("use-stellar/vue:runtime")

const DISCONNECTED_WALLET: WalletState = {
  connected: false,
  connecting: false,
  address: null,
  network: null,
  wallet: null,
  walletName: null,
  error: null,
  walletNetwork: null,
  walletNetworkPassphrase: null,
}

function resolveAutoConnect(option: StellarPluginOptions["autoConnect"]): ResolvedAutoConnect {
  const settings = typeof option === "object" ? option : { enabled: option === true }
  return Object.freeze({
    enabled: settings.enabled ?? false,
    storage: settings.storage ?? "local",
  })
}

// One connection state machine per runtime, shared by every useWallet() call.
const controllers = new WeakMap<StellarRuntime, WalletConnectionController>()

function resolveNetworkConfig(
  network: StellarNetwork,
  override: StellarPluginOptions["networkConfig"]
): NetworkConfig {
  const builtIn = NETWORK_CONFIGS[network]
  if (!override) return builtIn

  return {
    network,
    horizonUrl: override.horizonUrl ?? builtIn.horizonUrl,
    sorobanUrl: override.sorobanUrl ?? builtIn.sorobanUrl,
    networkPassphrase: override.networkPassphrase ?? builtIn.networkPassphrase,
    friendbotUrl: override.friendbotUrl ?? builtIn.friendbotUrl,
  }
}

/**
 * Builds a Stellar runtime without installing it as a plugin. Used by
 * {@link createStellarPlugin} itself, and by the test harness in
 * `use-stellar/vue/test-utils` to provide a runtime without a real app.
 */
export function createStellarRuntime(options: StellarPluginOptions = {}): StellarRuntime {
  const initialNetwork = options.network ?? "testnet"
  const network = shallowRef<StellarNetwork>(initialNetwork)
  const networkConfig = shallowRef(resolveNetworkConfig(initialNetwork, options.networkConfig))
  const transactionTimeout = options.transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT
  if (!Number.isInteger(transactionTimeout) || transactionTimeout <= 0) {
    throw new Error("transactionTimeout must be a positive integer")
  }
  const queryStore = new QueryStore(options.queryConfig)
  configureQueryLifecycle(queryStore, options.queryConfig ?? {})
  const connection = shallowRef({
    wallet: Object.freeze({ ...DISCONNECTED_WALLET, address: options.walletAddress ?? null }),
    watchAddress: undefined as string | null | undefined,
  })
  function setWalletAddress(address: string | null): void {
    connection.value = { ...connection.value, watchAddress: address }
  }
  const walletAddress = computed({
    get() {
      const { wallet, watchAddress } = connection.value
      return watchAddress === undefined ? wallet.address : watchAddress
    },
    set: setWalletAddress,
  })
  const autoConnect = resolveAutoConnect(options.autoConnect)
  const platform = detectPlatform()

  const runtime: StellarRuntime = {
    // Read-only: switchNetwork is the one way to change them, so the two
    // always describe the same network.
    get network() {
      return network.value
    },
    get networkConfig() {
      return networkConfig.value
    },
    switchNetwork(next, config): void {
      // Validate and resolve first, so a bad call leaves the runtime untouched.
      if (!Object.prototype.hasOwnProperty.call(NETWORK_CONFIGS, next)) {
        throw new Error(`@use-stellar/vue: unsupported network "${String(next)}"`)
      }
      const resolved = resolveNetworkConfig(next, config)
      network.value = next
      networkConfig.value = resolved
    },
    queryStore,
    transactionTimeout,
    get wallet() {
      return connection.value.wallet
    },
    setWallet(wallet, { preserveWatchAddress = false } = {}) {
      const snapshot = Object.freeze({ ...wallet })
      connection.value = {
        wallet: snapshot,
        watchAddress: preserveWatchAddress ? connection.value.watchAddress : undefined,
      }
      return snapshot
    },
    walletAddress,
    setWalletAddress,
    autoConnect,
    connect: walletType => controller.connect(walletType),
    disconnect: () => controller.disconnect(),
  }

  // The same connect/disconnect state machine the React provider and the
  // Svelte runtime run. It writes through setWallet, so every composable sees
  // the change; a watch address set by the app survives until the wallet
  // actually connects or disconnects.
  const controller = createWalletConnectionController(
    () => ({
      network: runtime.network,
      autoConnect: { ...autoConnect, persistAddress: false },
      canConnectWallet: platform.canConnectWallet,
      isServer: platform.isServer,
      platformKind: platform.kind,
    }),
    () => runtime.wallet,
    update => {
      const previous = runtime.wallet
      const next = typeof update === "function" ? update(previous) : update
      runtime.setWallet(next, { preserveWatchAddress: next.connected === previous.connected })
    },
    () => undefined
  )
  controllers.set(runtime, controller)
  return runtime
}

/**
 * While a wallet is connected, follows the account and network changes the
 * user makes inside it. Runs once per app, from the plugin, in the browser.
 * Returns a function that stops following.
 */
export function followWalletChanges(runtime: StellarRuntime): () => void {
  const controller = controllers.get(runtime)
  if (!controller) return () => undefined
  const scope = effectScope(true)
  scope.run(() => {
    watch(
      () => [runtime.wallet.connected, runtime.wallet.wallet] as const,
      (_value, _previous, onCleanup) => onCleanup(controller.subscribe()),
      { immediate: true }
    )
  })
  return () => scope.stop()
}

/** Builds the complete framework-neutral runtime passed to every write action. */
export function actionRuntime(runtime: StellarRuntime) {
  return {
    network: runtime.network,
    networkConfig: runtime.networkConfig,
    wallet: runtime.wallet,
    queryStore: runtime.queryStore,
    transactionTimeout: runtime.transactionTimeout,
  }
}

const restorations = new WeakMap<StellarRuntime, Promise<void>>()

/** Restore only in a browser, and only when the adapter permits silent reconnect. */
export function restoreWalletSession(
  runtime: StellarRuntime,
  storage: "local" | "session" = "local"
): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve()
  const existing = restorations.get(runtime)
  if (existing) return existing
  if (runtime.wallet.connected || runtime.wallet.connecting) return Promise.resolve()

  const network = runtime.network
  const networkConfig = runtime.networkConfig
  const networkPassphrase = networkConfig.networkPassphrase
  const originalAddress = runtime.walletAddress.value
  const pendingWallet = runtime.setWallet(
    { ...runtime.wallet, connecting: true },
    { preserveWatchAddress: true }
  )
  const isCurrent = () =>
    runtime.network === network &&
    runtime.networkConfig === networkConfig &&
    runtime.networkConfig.networkPassphrase === networkPassphrase &&
    runtime.wallet === pendingWallet &&
    !runtime.wallet.connected &&
    runtime.walletAddress.value === originalAddress

  const restoration = (async () => {
    try {
      const session = await readWalletSession(storage)
      if (!session || !isCurrent()) return
      const adapter = getWalletAdapter(session.wallet)
      if (!(await adapter.isAvailable()) || !isCurrent()) return
      const sameChain = !session.chain || session.chain === "stellar:" + network
      const canReconnect =
        sameChain && adapter.canAutoConnect ? await adapter.canAutoConnect(network) : false
      if (!isCurrent()) return
      if (!canReconnect) {
        runtime.setWallet({
          ...pendingWallet,
          connecting: false,
          wallet: session.wallet,
          walletName: adapter.metadata.name,
          address: session.address ?? null,
        })
        return
      }
      const connection = await adapter.connect(network)
      if (!isCurrent()) return
      const details = await adapter.getNetworkDetails(network)
      if (!isCurrent()) return
      runtime.setWallet({
        connected: true,
        connecting: false,
        address: connection.address,
        network,
        wallet: connection.wallet,
        walletName: adapter.metadata.name,
        error: null,
        walletNetwork: details.network,
        walletNetworkPassphrase: details.networkPassphrase,
      })
    } catch {
      // Missing storage, unavailable extensions and expired permissions leave
      // the app usable. AutoConnect must never fall back to prompting.
    } finally {
      if (runtime.wallet === pendingWallet) {
        runtime.setWallet({ ...pendingWallet, connecting: false }, { preserveWatchAddress: true })
      }
    }
  })().finally(() => {
    if (restorations.get(runtime) === restoration) restorations.delete(runtime)
  })
  restorations.set(runtime, restoration)
  return restoration
}

interface RuntimeApp {
  provide: (key: InjectionKey<StellarRuntime>, value: StellarRuntime) => unknown
  onUnmount?: (cleanup: () => void) => void
}

/** Shared installation path for plain Vue and the Nuxt runtime adapter. */
export function installStellarRuntime(
  app: RuntimeApp,
  options: StellarPluginOptions = {},
  isClient = typeof window !== "undefined"
): Promise<void> {
  const runtime = createStellarRuntime(options)
  app.provide(STELLAR_RUNTIME_KEY, runtime)
  if (!isClient || typeof window === "undefined") return Promise.resolve()
  const stopFollowing = followWalletChanges(runtime)
  app.onUnmount?.(stopFollowing)
  const { enabled, storage } = runtime.autoConnect
  return enabled ? restoreWalletSession(runtime, storage) : Promise.resolve()
}

/**
 * Vue plugin that installs the Stellar runtime — resolved network config plus
 * one shared query cache — so every composable in this package reads and
 * writes through the same instance.
 *
 * @example
 * import { createApp } from "vue"
 * import { createStellarPlugin } from "@use-stellar/vue"
 *
 * createApp(App).use(createStellarPlugin({ network: "testnet" })).mount("#app")
 */
export function createStellarPlugin(options: StellarPluginOptions = {}) {
  return {
    install(app: App): void {
      void installStellarRuntime(app, options)
    },
  }
}

/**
 * Reads the installed Stellar runtime.
 *
 * @throws {Error} when called outside a component tree the plugin was
 * installed on (or outside `app.runWithContext()` in tests).
 */
export function useStellarRuntime(): StellarRuntime {
  const runtime = inject(STELLAR_RUNTIME_KEY)
  if (!runtime) {
    throw new Error(
      "@use-stellar/vue: no plugin installed. Call " +
        "app.use(createStellarPlugin()) before using any composable."
    )
  }
  return runtime
}
