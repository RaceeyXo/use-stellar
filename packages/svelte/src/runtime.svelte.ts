import { getContext, hasContext, setContext, untrack } from "svelte"
import {
  NETWORK_CONFIGS,
  QueryStore,
  createWalletConnectionController,
  detectPlatform,
  type AutoConnectOptions,
  type NetworkConfig,
  type QueryConfig,
  type StellarNetwork,
  type WalletConnectionController,
  type WalletState,
  type WalletType,
} from "use-stellar/core"
import { configureQueryLifecycle } from "./internal/createQuery.svelte.js"

export interface SvelteQueryConfig extends QueryConfig {
  /** Refetch active queries when the window regains focus. Defaults to `true`. */
  refetchOnFocus?: boolean
  /** Refetch active queries when the device comes back online. Defaults to `true`. */
  refetchOnReconnect?: boolean
}

export interface StellarContextOptions {
  /** Defaults to `"testnet"`. */
  network?: SvelteStellarNetwork
  /** Override the built-in Horizon/Soroban endpoints for `network`. Any field left out keeps the default. */
  networkConfig?: Partial<
    Pick<NetworkConfig, "horizonUrl" | "sorobanUrl" | "networkPassphrase" | "friendbotUrl">
  >
  /** Cache configuration shared by every read API under this context. */
  queryConfig?: SvelteQueryConfig
  /** Seconds a built transaction remains valid. Defaults to 30. */
  transactionTimeout?: number
  /**
   * Restore the last wallet session in the browser, without prompting: a
   * wallet that would show a prompt is remembered but left disconnected.
   * Disabled by default.
   */
  autoConnect?: boolean | AutoConnectOptions
}

export interface StellarRuntime {
  /** The active network. Reactive: read it in a template, `$derived` or `$effect`. */
  readonly network: SvelteStellarNetwork
  /** Endpoints and passphrase for `network`. Reactive, like `network`. */
  readonly networkConfig: NetworkConfig
  /**
   * Moves the app to another network. Read APIs refetch from the new
   * endpoints and write APIs sign for it from their next call.
   */
  switchNetwork: (
    network: SvelteStellarNetwork,
    config?: StellarContextOptions["networkConfig"]
  ) => void
  /** One query cache per runtime, shared by every read API under it. */
  readonly queryStore: QueryStore
  readonly transactionTimeout: number
  readonly autoConnect: Readonly<Required<AutoConnectOptions>>
  /** The current wallet connection, read-only. Reactive. */
  readonly wallet: Readonly<WalletState>
  /** Asks the wallet to connect. The result, or the error, lands on `wallet`. */
  connect: (wallet?: WalletType) => Promise<void>
  /** Clears the connection and forgets any saved session. */
  disconnect: () => void
  /** Re-reads which network the wallet itself is on. */
  refreshWalletNetwork: () => Promise<void>
}

/** The runtime plus the controller hooks only the context needs. */
interface InternalRuntime extends StellarRuntime {
  readonly controller: WalletConnectionController
}

/** The networks with built-in endpoints. Override them with `networkConfig`. */
export type SvelteStellarNetwork = Exclude<StellarNetwork, "custom">

const RUNTIME_KEY = Symbol("@use-stellar/svelte:runtime")
const DEFAULT_TRANSACTION_TIMEOUT = 30

const DISCONNECTED_WALLET: WalletState = Object.freeze({
  connected: false,
  connecting: false,
  address: null,
  network: null,
  wallet: null,
  walletName: null,
  error: null,
  walletNetwork: null,
  walletNetworkPassphrase: null,
})

function resolveNetworkConfig(
  network: SvelteStellarNetwork,
  override: StellarContextOptions["networkConfig"]
): NetworkConfig {
  if (!Object.prototype.hasOwnProperty.call(NETWORK_CONFIGS, network)) {
    throw new Error(`@use-stellar/svelte: unsupported network "${String(network)}"`)
  }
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

function resolveAutoConnect(
  option: StellarContextOptions["autoConnect"]
): Readonly<Required<AutoConnectOptions>> {
  const settings = typeof option === "object" ? option : { enabled: option === true }
  return Object.freeze({
    enabled: settings.enabled ?? false,
    persistAddress: settings.persistAddress ?? false,
    storage: settings.storage ?? "local",
  })
}

/**
 * Builds a runtime without putting it in a component context. Use
 * {@link setStellarContext} in apps; this is for tests and for code that owns
 * its runtime explicitly. Create one per app (or per request on the server),
 * never at module scope in SvelteKit: module state is shared by every request.
 */
export function createStellarRuntime(options: StellarContextOptions = {}): StellarRuntime {
  const transactionTimeout = options.transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT
  if (!Number.isInteger(transactionTimeout) || transactionTimeout <= 0) {
    throw new Error("@use-stellar/svelte: transactionTimeout must be a positive integer")
  }
  const initialNetwork = options.network ?? "testnet"
  let network = $state.raw<SvelteStellarNetwork>(initialNetwork)
  let networkConfig = $state.raw(resolveNetworkConfig(initialNetwork, options.networkConfig))
  let wallet = $state.raw<Readonly<WalletState>>(DISCONNECTED_WALLET)

  const queryStore = new QueryStore(options.queryConfig)
  configureQueryLifecycle(queryStore, options.queryConfig ?? {})
  const autoConnect = resolveAutoConnect(options.autoConnect)
  const platform = detectPlatform()

  const controller = createWalletConnectionController(
    () => ({
      network,
      autoConnect: { ...autoConnect },
      canConnectWallet: platform.canConnectWallet,
      isServer: platform.isServer,
      platformKind: platform.kind,
    }),
    () => wallet,
    update => {
      const next = typeof update === "function" ? update(wallet) : update
      wallet = Object.freeze({ ...next })
    },
    () => undefined
  )

  const runtime: InternalRuntime = {
    get network() {
      return network
    },
    get networkConfig() {
      return networkConfig
    },
    switchNetwork(next, config) {
      // Resolve first, so a bad call leaves the runtime untouched.
      const resolved = resolveNetworkConfig(next, config)
      network = next
      networkConfig = resolved
    },
    queryStore,
    transactionTimeout,
    autoConnect,
    get wallet() {
      return wallet
    },
    connect: walletType => controller.connect(walletType),
    disconnect: () => controller.disconnect(),
    refreshWalletNetwork: () => controller.refreshWalletNetwork(),
    controller,
  }
  return runtime
}

function isRuntime(value: StellarContextOptions | StellarRuntime): value is StellarRuntime {
  return "queryStore" in value && "connect" in value
}

/**
 * Creates the Stellar runtime and makes it available to this component and
 * its children. Call it once, during initialisation of the root component
 * (in SvelteKit, `src/routes/+layout.svelte`). Each call makes a separate
 * runtime, so two apps on one page, or two requests on one server, never
 * share wallet or cache state.
 *
 * In the browser it also keeps the wallet in sync with the extension and,
 * with `autoConnect`, restores the last session without prompting. None of
 * that runs during server rendering.
 */
export function setStellarContext(
  options: StellarContextOptions | StellarRuntime = {}
): StellarRuntime {
  const runtime = isRuntime(options) ? options : createStellarRuntime(options)
  setContext(RUNTIME_KEY, runtime)

  const controller = (runtime as Partial<InternalRuntime>).controller
  if (controller) {
    // Effects never run on the server, so neither does any wallet call.
    $effect(() => controller.restore())
    $effect(() => {
      // Follow the wallet's own account and network changes while connected.
      void runtime.wallet.connected
      void runtime.wallet.wallet
      return untrack(() => controller.subscribe())
    })
  }
  return runtime
}

/**
 * The runtime {@link setStellarContext} created in a parent component. Call it
 * during component initialisation, like any Svelte context.
 */
export function getStellarRuntime(): StellarRuntime {
  let runtime: StellarRuntime | undefined
  try {
    runtime = hasContext(RUNTIME_KEY) ? getContext<StellarRuntime>(RUNTIME_KEY) : undefined
  } catch {
    throw new Error(
      "@use-stellar/svelte: getStellarRuntime() was called outside component initialisation. " +
        "Call it (or any use* API) at the top level of a component's <script>, not in an event handler or a timer."
    )
  }
  if (!runtime) {
    throw new Error(
      "@use-stellar/svelte: no Stellar runtime found. Call setStellarContext() in a parent " +
        "component, usually src/routes/+layout.svelte, before any child reads it."
    )
  }
  return runtime
}

/** The narrow runtime every core write action takes, read at call time. */
export function actionRuntime(runtime: StellarRuntime) {
  return {
    network: runtime.network,
    networkConfig: runtime.networkConfig,
    wallet: runtime.wallet,
    queryStore: runtime.queryStore,
    transactionTimeout: runtime.transactionTimeout,
  }
}
