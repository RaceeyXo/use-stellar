import {
  getWalletAdapters,
  type StellarError,
  type WalletAdapterMetadata,
  type WalletState,
  type WalletType,
} from "use-stellar/core"
import { getStellarRuntime } from "./runtime.svelte.js"

export interface UseWalletReturn {
  readonly address: string | null
  readonly connected: boolean
  readonly connecting: boolean
  readonly walletName: string | null
  readonly error: StellarError | null
  /** The full connection, including the network the wallet itself is on. */
  readonly state: Readonly<WalletState>
  /** Registered wallets that answer as installed in this browser. Empty on the server. */
  readonly availableWallets: readonly WalletAdapterMetadata[]
  /** Asks the wallet to connect. A refusal lands on `error` as `WALLET_REQUEST_REJECTED`. */
  connect: (wallet?: WalletType) => Promise<void>
  disconnect: () => void
}

/**
 * The wallet of the nearest {@link setStellarContext}. Every component that
 * calls it reads and changes the same connection. Session restore is set on
 * the context (`autoConnect`), not here.
 */
export function useWallet(): UseWalletReturn {
  const runtime = getStellarRuntime()
  let availableWallets = $state.raw<readonly WalletAdapterMetadata[]>([])

  // Asking an extension whether it is installed is a browser call: effects
  // never run during server rendering.
  $effect(() => {
    let cancelled = false
    void (async () => {
      const found: WalletAdapterMetadata[] = []
      for (const adapter of getWalletAdapters()) {
        try {
          if (await adapter.isAvailable()) found.push(adapter.metadata)
        } catch {
          // A wallet that cannot say whether it is installed counts as absent.
        }
      }
      if (!cancelled) availableWallets = found
    })()
    return () => {
      cancelled = true
    }
  })

  return {
    get address() {
      return runtime.wallet.address
    },
    get connected() {
      return runtime.wallet.connected
    },
    get connecting() {
      return runtime.wallet.connecting
    },
    get walletName() {
      return runtime.wallet.walletName
    },
    get error() {
      return runtime.wallet.error
    },
    get state() {
      return runtime.wallet
    },
    get availableWallets() {
      return availableWallets
    },
    connect: wallet => runtime.connect(wallet),
    disconnect: () => runtime.disconnect(),
  }
}
