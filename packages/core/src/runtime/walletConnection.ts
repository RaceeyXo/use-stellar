import { createStellarError, toStellarError } from "../errors"
import type { AutoConnectOptions, StellarNetwork, WalletState, WalletType } from "../types"
import { getWalletAdapter } from "../wallets"
import type { WalletAdapter, WalletChange } from "../wallets"
import { readWalletSession, writeWalletSession } from "./walletSession"

export interface WalletConnectionOptions {
  network: StellarNetwork
  autoConnect: Required<AutoConnectOptions>
  canConnectWallet: boolean
  isServer: boolean
  platformKind: string
}

export interface WalletConnectionController {
  connect: (wallet?: WalletType) => Promise<void>
  disconnect: () => void
  refreshWalletNetwork: () => Promise<void>
  restore: () => () => void
  subscribe: () => () => void
  dispose: () => void
}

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

async function resolveWalletNetwork(adapter: WalletAdapter, network: StellarNetwork) {
  const state = await adapter.getNetworkDetails(network)
  return { walletNetwork: state.network, walletNetworkPassphrase: state.networkPassphrase }
}

export function assertWalletNetwork(network: StellarNetwork, wallet: WalletState): void {
  if (wallet.walletNetwork && wallet.walletNetwork !== network) {
    throw createStellarError(
      "WRONG_NETWORK",
      `Network mismatch: Provider is on ${network} but wallet is on ${wallet.walletNetwork}. ` +
        `Switch your wallet to ${network} or call refreshWalletNetwork() to update.`
    )
  }
}

export function createWalletConnectionController(
  getOptions: () => WalletConnectionOptions,
  getWallet: () => WalletState,
  setWallet: (update: WalletState | ((previous: WalletState) => WalletState)) => void,
  setRestoredWallet: (wallet: WalletType | null) => void
): WalletConnectionController {
  let active = true
  let operation = 0
  const safeSetWallet = (update: WalletState | ((previous: WalletState) => WalletState)) => {
    if (active) setWallet(update)
  }

  const connect = async (walletType: WalletType = "freighter") => {
    const id = ++operation
    const options = getOptions()
    if (!options.canConnectWallet) {
      safeSetWallet(previous => ({
        ...previous,
        error: createStellarError(
          "VALIDATION_ERROR",
          options.isServer
            ? 'Wallet connection is only available in the browser. Move your component to a "use client" boundary in Next.js / Remix.'
            : `Wallet connection is not available on platform: ${options.platformKind}`
        ),
      }))
      return
    }
    safeSetWallet(previous => ({ ...previous, connecting: true, error: null }))
    try {
      const adapter = getWalletAdapter(walletType)
      const connection = await adapter.connect(options.network)
      const walletNetwork = await resolveWalletNetwork(adapter, options.network)
      if (!active || id !== operation) return
      safeSetWallet({
        connected: true,
        connecting: false,
        address: connection.address,
        network: options.network,
        wallet: connection.wallet,
        walletName: adapter.metadata.name,
        error: null,
        ...walletNetwork,
      })
      setRestoredWallet(null)
      if (options.autoConnect.enabled) {
        void writeWalletSession(options.autoConnect.storage, {
          wallet: String(connection.wallet),
          ...(options.autoConnect.persistAddress ? { address: connection.address } : {}),
        })
      }
    } catch (cause) {
      if (active && id === operation) {
        safeSetWallet(previous => ({
          ...previous,
          connecting: false,
          error: toStellarError(cause),
        }))
      }
    }
  }

  const disconnect = () => {
    operation += 1
    const wallet = getWallet()
    if (wallet.wallet) {
      try {
        void getWalletAdapter(wallet.wallet).disconnect?.()
      } catch {
        /* state is cleared below */
      }
    }
    const { autoConnect } = getOptions()
    setRestoredWallet(null)
    void writeWalletSession(autoConnect.storage, null)
    safeSetWallet(DISCONNECTED_WALLET)
  }

  const refreshWalletNetwork = async () => {
    const wallet = getWallet()
    if (!wallet.connected || !wallet.wallet) return
    try {
      const resolved = await resolveWalletNetwork(
        getWalletAdapter(wallet.wallet),
        getOptions().network
      )
      safeSetWallet(previous => ({ ...previous, ...resolved, error: null }))
    } catch (cause) {
      safeSetWallet(previous => ({ ...previous, error: toStellarError(cause) }))
    }
  }

  const restore = () => {
    const options = getOptions()
    if (!options.autoConnect.enabled || options.isServer) return () => undefined
    let cancelled = false
    void (async () => {
      try {
        const session = await readWalletSession(options.autoConnect.storage)
        if (!session || cancelled || !active) return
        const adapter = getWalletAdapter(session.wallet)
        if (!(await adapter.isAvailable()) || cancelled || !active) {
          setRestoredWallet(session.wallet)
          return
        }
        const silent = adapter.canAutoConnect
          ? await adapter.canAutoConnect(options.network)
          : false
        if (cancelled || !active) return
        if (silent) await connect(session.wallet)
        else {
          setRestoredWallet(session.wallet)
          safeSetWallet(previous => ({
            ...previous,
            wallet: session.wallet,
            walletName: adapter.metadata.name,
            ...(session.address ? { address: session.address } : {}),
          }))
        }
      } catch {
        void writeWalletSession(options.autoConnect.storage, null)
      }
    })()
    return () => {
      cancelled = true
    }
  }

  const subscribe = () => {
    const wallet = getWallet()
    const options = getOptions()
    if (!wallet.connected || !wallet.wallet || options.isServer) return () => undefined
    let adapter: WalletAdapter
    try {
      adapter = getWalletAdapter(wallet.wallet)
    } catch {
      return () => undefined
    }
    if (!adapter.subscribe) return () => undefined
    return adapter.subscribe((change: WalletChange) => {
      if (!active) return
      if (change.disconnected) {
        setRestoredWallet(null)
        void writeWalletSession(options.autoConnect.storage, null)
        safeSetWallet(DISCONNECTED_WALLET)
        return
      }
      safeSetWallet(previous =>
        previous.connected
          ? {
              ...previous,
              address: change.address ?? previous.address,
              walletNetwork: change.network,
              walletNetworkPassphrase: change.networkPassphrase,
            }
          : previous
      )
    })
  }

  return {
    connect,
    disconnect,
    refreshWalletNetwork,
    restore,
    subscribe,
    dispose: () => {
      active = false
      operation += 1
    },
  }
}
