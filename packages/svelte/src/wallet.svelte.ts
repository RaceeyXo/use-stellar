import {
  createWalletController,
  canAutoConnect,
  getAvailableWallets,
  type StellarNetwork,
  type WalletAdapter,
  type WalletConnectionState,
  type WalletError,
  type WalletInfo,
} from "use-stellar/core"

export interface UseWalletOptions {
  network?: StellarNetwork
  adapters?: WalletAdapter[]
  autoConnect?: boolean
}

export interface UseWalletReturn {
  readonly address: string | null
  readonly connected: boolean
  readonly connecting: boolean
  readonly walletName: string | null
  readonly error: WalletError | null
  readonly availableWallets: WalletInfo[]
  connect: (walletId: string) => Promise<void>
  disconnect: () => Promise<void>
}

const isBrowser = (): boolean =>
  typeof window !== "undefined" && typeof document !== "undefined"

/**
 * Svelte 5 rune adapter over the React-free core wallet connection module.
 * Safe to instantiate during SSR: browser-only autoConnect never runs on the server.
 */
export function useWallet(options: UseWalletOptions = {}): UseWalletReturn {
  const network: StellarNetwork = options.network ?? "testnet"

  const controller = createWalletController({
    network,
    adapters: options.adapters,
  })

  const initial: WalletConnectionState = controller.getState()

  let address = $state<string | null>(initial.address)
  let connected = $state<boolean>(initial.connected)
  let connecting = $state<boolean>(initial.connecting)
  let walletName = $state<string | null>(initial.walletName)
  let error = $state<WalletError | null>(initial.error)
  let availableWallets = $state<WalletInfo[]>(
    isBrowser() ? getAvailableWallets(options.adapters) : [],
  )

  function syncState(next: WalletConnectionState): void {
    address = next.address
    connected = next.connected
    connecting = next.connecting
    walletName = next.walletName
    error = next.error
  }

  $effect(() => {
    const unsubscribe = controller.subscribe(syncState)

    if (isBrowser()) {
      availableWallets = getAvailableWallets(options.adapters)

      if (options.autoConnect && canAutoConnect(network)) {
        void controller.restoreSession()
      }
    }

    return () => {
      unsubscribe()
    }
  })

  async function connect(walletId: string): Promise<void> {
    if (!isBrowser()) return
    await controller.connect(walletId)
  }

  async function disconnect(): Promise<void> {
    if (!isBrowser()) return
    await controller.disconnect()
  }

  return {
    get address() {
      return address
    },
    get connected() {
      return connected
    },
    get connecting() {
      return connecting
    },
    get walletName() {
      return walletName
    },
    get error() {
      return error
    },
    get availableWallets() {
      return availableWallets
    },
    connect,
    disconnect,
  }
}
