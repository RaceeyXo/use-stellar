import { useMemo } from "react"
import { useStellarContext } from "../context/StellarProvider"
import type { WalletState, WalletType } from "../types"

export interface UseWalletReturn extends WalletState {
  connect: (wallet?: WalletType) => Promise<void>
  disconnect: () => void
  refreshWalletNetwork: () => Promise<void>
  /**
   * `true` while the wallet reports a different network from the provider's
   * `network` prop. Write actions throw `WRONG_NETWORK` in this state.
   */
  isNetworkMismatch: boolean
  /**
   * The wallet a previous session used, restored from storage but not
   * connected — because reconnecting it would have raised an approval prompt.
   * Pre-select it in your connect UI and let the user click.
   */
  restoredWallet: WalletType | null
}

/**
 * Wallet connection state and the functions that change it.
 *
 * The lifecycle lives in `StellarProvider`, not in this hook: session restore
 * and the wallet change subscription run once per provider however many
 * components call `useWallet()`, and a `connect()` finishes even if the
 * component that started it unmounts. When two connects overlap, the last
 * one wins.
 *
 * When the provider is given `autoConnect`, the previous session is restored on
 * mount — reconnected outright if the wallet allows it silently, otherwise
 * surfaced as `restoredWallet` so your UI can pre-select it without prompting.
 *
 * While connected, changes the user makes inside their wallet extension
 * (switching account or network) update `address` and `walletNetwork`. When
 * the app changes the provider's `network`, `network` follows it and the
 * wallet's network is re-read without a prompt.
 *
 * @example
 * const { address, connect, disconnect, isNetworkMismatch } = useWallet()
 * await connect("freighter")
 */
export function useWallet(): UseWalletReturn {
  const { wallet, network, walletController, restoredWallet } = useStellarContext()
  const isNetworkMismatch = useMemo(
    () => Boolean(wallet.connected && wallet.walletNetwork && network !== wallet.walletNetwork),
    [wallet.connected, wallet.walletNetwork, network]
  )

  return {
    ...wallet,
    connect: walletController.connect,
    disconnect: walletController.disconnect,
    refreshWalletNetwork: walletController.refreshWalletNetwork,
    isNetworkMismatch,
    restoredWallet,
  }
}
