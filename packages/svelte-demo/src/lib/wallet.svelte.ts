/**
 * Wallet state for the demo.
 *
 * TODO(svelte-07): replace this file with the adapter's own runes once
 * `@use-stellar/svelte` ships them (the package is still a scaffold that only
 * re-exports the core cache defaults). Until then the demo owns the wiring, kept
 * in one place and shaped like the runes describe (`address`, `connected`,
 * `connecting`, `walletName`, `error`, `availableWallets`, `connect`,
 * `disconnect`), so the swap is one import.
 */
import {
  freighterAdapter,
  getWalletAdapter,
  hasWalletAdapter,
  toStellarError,
  type StellarNetwork,
  type WalletState,
  type WalletType,
} from "use-stellar/core"
import { NETWORK, networkConfig, queryStore } from "./config"

/** Freighter is the only wallet the demo connects to. */
export const FREIGHTER_ID: WalletType = freighterAdapter.metadata.type

const DISCONNECTED: WalletState = {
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

/** Shared, rune-backed wallet state: every panel reads the same object. */
export const wallet = $state<WalletState>({ ...DISCONNECTED })

/** Ids of the installed wallets this browser can actually reach. */
export const availableWallets = $state<WalletType[]>([])

// Each connect or disconnect takes a number. A result that lands after a newer
// call started is dropped, so two quick clicks cannot leave the UI stuck on
// "connecting" or show a wallet the user already moved away from.
let attempt = 0

export async function refreshAvailableWallets(ids: readonly WalletType[] = [FREIGHTER_ID]) {
  const found: WalletType[] = []
  for (const id of ids) {
    if (!hasWalletAdapter(id)) continue
    try {
      if (await getWalletAdapter(id).isAvailable()) found.push(id)
    } catch {
      // A wallet that cannot say whether it is installed is treated as absent.
    }
  }
  availableWallets.splice(0, availableWallets.length, ...found)
}

export async function connect(id: WalletType = FREIGHTER_ID): Promise<void> {
  const current = ++attempt
  Object.assign(wallet, DISCONNECTED, { connecting: true })
  try {
    const adapter = getWalletAdapter(id)
    const connection = await adapter.connect(NETWORK as StellarNetwork)
    if (current !== attempt) return
    Object.assign(wallet, {
      connected: true,
      connecting: false,
      address: connection.address,
      network: NETWORK,
      wallet: connection.wallet,
      walletName: adapter.metadata.name,
      error: null,
      walletNetwork: connection.network,
      // Without the passphrase the write actions cannot tell that the wallet is
      // on another network, and would let it sign for the wrong one.
      walletNetworkPassphrase: connection.networkPassphrase,
    })
  } catch (cause) {
    if (current !== attempt) return
    Object.assign(wallet, DISCONNECTED, { error: toStellarError(cause) })
  }
}

export async function disconnect(): Promise<void> {
  const current = ++attempt
  const previous = wallet.wallet
  Object.assign(wallet, DISCONNECTED)
  if (!previous || !hasWalletAdapter(previous)) return
  try {
    await getWalletAdapter(previous).disconnect?.()
  } catch (cause) {
    if (current === attempt) Object.assign(wallet, DISCONNECTED, { error: toStellarError(cause) })
  }
}

/** True when the wallet itself is on another network than the demo. */
export function isNetworkMismatch(): boolean {
  return (
    wallet.connected &&
    typeof wallet.walletNetworkPassphrase === "string" &&
    wallet.walletNetworkPassphrase !== networkConfig.networkPassphrase
  )
}

/**
 * The narrow runtime `sendPayment` needs: network, wallet state, and the shared
 * query store. Same shape the React and Vue providers build.
 */
export const demoRuntime = {
  get network(): StellarNetwork {
    return NETWORK
  },
  get networkConfig() {
    return networkConfig
  },
  get wallet(): WalletState {
    return wallet
  },
  get queryStore() {
    return queryStore
  },
}
