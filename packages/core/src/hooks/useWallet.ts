import { useMemo } from "react"
import { useStellarContext } from "../context/StellarProvider"
import type { WalletState, WalletType } from "../types"

export interface UseWalletReturn extends WalletState {
  connect: (wallet?: WalletType) => Promise<void>
  disconnect: () => void
  refreshWalletNetwork: () => Promise<void>
  isNetworkMismatch: boolean
  restoredWallet: WalletType | null
}

/** Reads the single wallet lifecycle owned by StellarProvider. */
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
