/** @jest-environment jsdom */

import { createApp, effectScope, nextTick } from "vue"
import {
  WalletAdapterError,
  readWalletSession,
  registerWalletAdapter,
  type StellarNetwork,
  type WalletAdapter,
  type WalletType,
} from "use-stellar/core"
import { STELLAR_RUNTIME_KEY, installStellarRuntime, type StellarPluginOptions } from "./plugin"
import { useNetwork } from "./useNetwork"
import { useWallet } from "./useWallet"

const ADDRESS = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const OTHER_ADDRESS = "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO"
const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015"

function testWallet(type: WalletType, overrides: Partial<WalletAdapter> = {}): WalletAdapter {
  const adapter: WalletAdapter = {
    metadata: { type, name: `Test ${String(type)}`, supported: true, platforms: ["web"] },
    isAvailable: async () => true,
    connect: async (network: StellarNetwork) => ({
      address: ADDRESS,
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

const scopes: Array<{ stop: () => void; unmount: () => void }> = []

/** Installs the plugin the way an app does, then runs `setup` inside it. */
function mountWith<T>(setup: () => T, options: StellarPluginOptions = { network: "testnet" }) {
  const app = createApp({})
  const cleanups: Array<() => void> = []
  void installStellarRuntime(
    {
      provide: (key, value) => app.provide(key, value),
      onUnmount: cleanup => cleanups.push(cleanup),
    },
    options
  )
  const runtime = app._context.provides[STELLAR_RUNTIME_KEY as symbol]
  const scope = effectScope()
  const value = scope.run(() => app.runWithContext(setup)) as T
  scopes.push({ stop: () => scope.stop(), unmount: () => cleanups.forEach(fn => fn()) })
  return { value, runtime }
}

async function settle() {
  for (let i = 0; i < 5; i++) await Promise.resolve()
  await new Promise(resolve => setTimeout(resolve, 0))
  await nextTick()
}

beforeEach(() => {
  localStorage.clear()
  testWallet("freighter")
})

afterEach(() => {
  while (scopes.length) {
    const scope = scopes.pop()!
    scope.stop()
    scope.unmount()
  }
})

test("connect fills every WalletState field, including the wallet's network", async () => {
  const { value: wallet } = mountWith(() => useWallet())
  expect(wallet.connected.value).toBe(false)

  const pending = wallet.connect("freighter")
  expect(wallet.connecting.value).toBe(true)
  await pending

  expect(wallet.state.value).toEqual({
    connected: true,
    connecting: false,
    address: ADDRESS,
    network: "testnet",
    wallet: "freighter",
    walletName: "Test freighter",
    error: null,
    walletNetwork: "testnet",
    walletNetworkPassphrase: TESTNET_PASSPHRASE,
  })
  expect(wallet.address.value).toBe(ADDRESS)
  expect(wallet.walletName.value).toBe("Test freighter")
})

test("other composables follow the connection through the runtime", async () => {
  const { value } = mountWith(() => ({ wallet: useWallet(), network: useNetwork() }))
  await value.wallet.connect()
  expect(value.network.walletNetwork.value).toBe("testnet")
  expect(value.network.isMismatch.value).toBe(false)
})

test("a rejected connection sets WALLET_REQUEST_REJECTED and stops connecting", async () => {
  testWallet("freighter", {
    connect: async () => {
      throw new WalletAdapterError("wallet_access_rejected", "User declined")
    },
  })
  const { value: wallet } = mountWith(() => useWallet())
  await wallet.connect("freighter")
  expect(wallet.connecting.value).toBe(false)
  expect(wallet.connected.value).toBe(false)
  expect(wallet.error.value?.code).toBe("WALLET_REQUEST_REJECTED")
})

test("two overlapping connects never leave the state connecting", async () => {
  let release!: () => void
  const gate = new Promise<void>(resolve => (release = resolve))
  testWallet("albedo", {
    connect: async network => {
      await gate
      return {
        address: OTHER_ADDRESS,
        wallet: "albedo",
        network,
        networkPassphrase: TESTNET_PASSPHRASE,
      }
    },
  })
  const { value: wallet } = mountWith(() => useWallet())
  const first = wallet.connect("albedo")
  const second = wallet.connect("freighter")
  await second
  release()
  await first
  expect(wallet.connecting.value).toBe(false)
  // The last connect wins.
  expect(wallet.state.value.wallet).toBe("freighter")
  expect(wallet.address.value).toBe(ADDRESS)
})

test("with autoConnect, connect saves the session and disconnect clears it", async () => {
  const { value: wallet } = mountWith(() => useWallet(), {
    network: "testnet",
    autoConnect: true,
  })
  await wallet.connect("freighter")
  await settle()
  expect(await readWalletSession("local")).toMatchObject({ wallet: "freighter" })

  wallet.disconnect()
  await settle()
  expect(wallet.connected.value).toBe(false)
  expect(wallet.address.value).toBeNull()
  expect(await readWalletSession("local")).toBeNull()
})

test("without autoConnect, connect saves nothing", async () => {
  const { value: wallet } = mountWith(() => useWallet())
  await wallet.connect("freighter")
  await settle()
  expect(await readWalletSession("local")).toBeNull()
})

test("availableWallets leaves out wallets that are not installed or not for this platform", async () => {
  testWallet("albedo", { isAvailable: async () => false })
  testWallet("rabet", {
    metadata: { type: "rabet", name: "Native only", supported: true, platforms: ["native"] },
  })
  testWallet("xbull", {
    isAvailable: async () => {
      throw new Error("extension crashed")
    },
  })
  const { value: wallet } = mountWith(() => useWallet())
  expect(wallet.availableWallets.value).toEqual([])
  await settle()
  const types = wallet.availableWallets.value.map(meta => meta.type)
  expect(types).toContain("freighter")
  expect(types).not.toContain("albedo")
  expect(types).not.toContain("rabet")
  expect(types).not.toContain("xbull")
})

test("an app watch address survives connecting, and is replaced once connected", async () => {
  const { value: wallet, runtime } = mountWith(() => useWallet())
  runtime.setWalletAddress(OTHER_ADDRESS)
  const pending = wallet.connect("freighter")
  expect(runtime.walletAddress.value).toBe(OTHER_ADDRESS)
  await pending
  expect(runtime.walletAddress.value).toBe(ADDRESS)
})

test("an account switch inside the wallet updates the address while connected", async () => {
  let notify!: (change: {
    address?: string
    network: StellarNetwork
    networkPassphrase: string
  }) => void
  const unsubscribe = jest.fn()
  testWallet("freighter", {
    subscribe: listener => {
      notify = listener as typeof notify
      return unsubscribe
    },
  })
  const { value: wallet } = mountWith(() => useWallet())
  await wallet.connect("freighter")
  await nextTick()
  notify({ address: OTHER_ADDRESS, network: "testnet", networkPassphrase: TESTNET_PASSPHRASE })
  expect(wallet.address.value).toBe(OTHER_ADDRESS)

  wallet.disconnect()
  await nextTick()
  expect(unsubscribe).toHaveBeenCalled()
})
