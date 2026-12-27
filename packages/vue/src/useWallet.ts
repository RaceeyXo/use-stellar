import { computed, shallowRef, type ComputedRef, type ShallowRef } from "vue"
import {
  detectPlatform,
  getWalletAdapters,
  type StellarError,
  type WalletAdapterMetadata,
  type WalletState,
  type WalletType,
} from "use-stellar/core"
import { useStellarRuntime } from "./plugin"

export interface UseWalletReturn {
  address: ComputedRef<string | null>
  connected: ComputedRef<boolean>
  connecting: ComputedRef<boolean>
  walletName: ComputedRef<string | null>
  error: ComputedRef<StellarError | null>
  /** The full connection, including the network the wallet itself is on. */
  state: ComputedRef<Readonly<WalletState>>
  /**
   * Registered wallets that answer as installed and run on this platform.
   * Filled in shortly after the first call in the browser; always empty on
   * the server.
   */
  availableWallets: Readonly<ShallowRef<readonly WalletAdapterMetadata[]>>
  /**
   * Asks the wallet to connect (Freighter by default). A refusal lands on
   * `error` as `WALLET_REQUEST_REJECTED`, with `connecting` back to `false`.
   */
  connect: (wallet?: WalletType) => Promise<void>
  /** Disconnects the wallet and clears the saved session. */
  disconnect: () => void
}

async function findAvailableWallets(): Promise<WalletAdapterMetadata[]> {
  const platform = detectPlatform()
  const found: WalletAdapterMetadata[] = []
  for (const adapter of getWalletAdapters()) {
    const { platforms } = adapter.metadata
    if (platforms && platform.kind !== "server" && !platforms.includes(platform.kind)) continue
    try {
      if (await adapter.isAvailable()) found.push(adapter.metadata)
    } catch {
      // A wallet that cannot say whether it is installed counts as absent.
    }
  }
  return found
}

/**
 * The app's wallet connection, and the functions that change it. Every
 * component that calls it reads and changes the same connection, through the
 * runtime, so read and write composables follow a connect or disconnect.
 *
 * Session restore is set on the plugin (`autoConnect`), not here. With
 * `autoConnect` enabled, `connect()` saves the session that the next page
 * load restores.
 *
 * @example
 * const { address, connected, connect, disconnect, availableWallets } = useWallet()
 * await connect("freighter")
 */
export function useWallet(): UseWalletReturn {
  const runtime = useStellarRuntime()
  const availableWallets = shallowRef<readonly WalletAdapterMetadata[]>([])

  // Asking an extension whether it is installed is a browser call.
  if (typeof window !== "undefined") {
    void findAvailableWallets().then(found => {
      availableWallets.value = found
    })
  }

  return {
    address: computed(() => runtime.wallet.address),
    connected: computed(() => runtime.wallet.connected),
    connecting: computed(() => runtime.wallet.connecting),
    walletName: computed(() => runtime.wallet.walletName),
    error: computed(() => runtime.wallet.error),
    state: computed(() => runtime.wallet),
    availableWallets,
    connect: wallet => runtime.connect(wallet),
    disconnect: () => runtime.disconnect(),
  }
}
