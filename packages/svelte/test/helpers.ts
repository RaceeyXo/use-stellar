import { flushSync, mount, unmount } from "svelte"
import {
  registerWalletAdapter,
  type StellarNetwork,
  type WalletAdapter,
  type WalletType,
} from "use-stellar/core"
import type { StellarContextOptions, StellarRuntime } from "../src/index.js"
import Harness from "./fixtures/Harness.svelte"

/** A valid testnet account. Tests never touch mainnet. */
export const TESTNET_ACCOUNT = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015"

/** Mounts `setup` under a fresh Stellar context, as a component would call it. */
export function withContext<T>(
  setup: () => T,
  options: StellarContextOptions | StellarRuntime = { network: "testnet" }
) {
  let captured!: { runtime: StellarRuntime; value: unknown }
  const target = document.createElement("div")
  document.body.appendChild(target)
  const component = mount(Harness, {
    target,
    props: { options, setup, expose: value => (captured = value) },
  })
  flushSync()
  return {
    runtime: captured.runtime,
    value: captured.value as T,
    destroy() {
      unmount(component)
      flushSync()
      target.remove()
    },
  }
}

/** Lets pending promises settle, then flushes Svelte's effects. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve()
  await new Promise(resolve => setTimeout(resolve, 0))
  flushSync()
}

/** Registers a scripted wallet under `type`, replacing any earlier one. */
export function registerTestWallet(
  type: WalletType,
  overrides: Partial<WalletAdapter> = {}
): WalletAdapter {
  const adapter: WalletAdapter = {
    metadata: { type, name: `Test wallet ${String(type)}`, supported: true, platforms: ["web"] },
    isAvailable: async () => true,
    connect: async (network: StellarNetwork) => ({
      address: TESTNET_ACCOUNT,
      wallet: type,
      network,
      networkPassphrase: TESTNET_PASSPHRASE,
    }),
    getNetworkDetails: async () => ({ network: "testnet", networkPassphrase: TESTNET_PASSPHRASE }),
    signTransaction: async xdr => xdr,
    ...overrides,
  }
  registerWalletAdapter(adapter, { override: true })
  return adapter
}
