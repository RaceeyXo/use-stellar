import { flushSync, mount, unmount } from "svelte"
import { afterEach, describe, expect, it } from "vitest"
import { createStellarRuntime, getStellarRuntime, type StellarRuntime } from "../../src/index.js"
import Orphan from "../fixtures/Orphan.svelte"
import WalletApp from "../fixtures/WalletApp.svelte"
import { TESTNET_ACCOUNT, registerTestWallet, settle, withContext } from "../helpers.js"

const TEST_WALLET = "svelte-runtime-test"

afterEach(() => {
  document.body.innerHTML = ""
  localStorage.clear()
})

function mountApp() {
  let runtime!: StellarRuntime
  const target = document.createElement("div")
  document.body.appendChild(target)
  const app = mount(WalletApp, { target, props: { expose: value => (runtime = value) } })
  flushSync()
  return {
    runtime,
    text: () => target.querySelector("[data-testid=address]")?.textContent,
    destroy: () => unmount(app),
  }
}

describe("getStellarRuntime", () => {
  it("names the fix when no context was set above the component", () => {
    const target = document.createElement("div")
    expect(() => mount(Orphan, { target })).toThrow(
      /no Stellar runtime found\. Call setStellarContext\(\) in a parent component/
    )
  })

  it("explains that it must run during component initialisation", () => {
    expect(() => getStellarRuntime()).toThrow(/outside component initialisation/)
  })

  it("returns the runtime a parent created", () => {
    const { runtime, value, destroy } = withContext(() => getStellarRuntime())
    expect(value).toBe(runtime)
    destroy()
  })
})

describe("wallet state", () => {
  it("updates a child component that reads it, on connect and on disconnect", async () => {
    registerTestWallet(TEST_WALLET)
    const app = mountApp()
    expect(app.text()).toBe("disconnected")

    await app.runtime.connect(TEST_WALLET)
    await settle()
    expect(app.text()).toBe(TESTNET_ACCOUNT)
    expect(app.runtime.wallet).toMatchObject({
      connected: true,
      network: "testnet",
      walletName: `Test wallet ${TEST_WALLET}`,
    })

    app.runtime.disconnect()
    flushSync()
    expect(app.text()).toBe("disconnected")
    app.destroy()
  })

  it("is read-only from outside: changes go through the runtime's methods", () => {
    const runtime = createStellarRuntime()
    expect(() => {
      ;(runtime.wallet as { connected: boolean }).connected = true
    }).toThrow(TypeError)
    expect(Object.getOwnPropertyDescriptor(runtime, "wallet")?.set).toBeUndefined()
  })
})

describe("isolation", () => {
  it("gives two apps on one page separate runtimes, caches and wallets", async () => {
    registerTestWallet(TEST_WALLET)
    const first = mountApp()
    const second = mountApp()
    expect(first.runtime).not.toBe(second.runtime)
    expect(first.runtime.queryStore).not.toBe(second.runtime.queryStore)

    await first.runtime.connect(TEST_WALLET)
    await settle()
    expect(first.text()).toBe(TESTNET_ACCOUNT)
    expect(second.text()).toBe("disconnected")
    expect(second.runtime.wallet.connected).toBe(false)
    first.destroy()
    second.destroy()
  })
})

describe("options", () => {
  it("defaults to testnet and a 30 second transaction timeout", () => {
    const runtime = createStellarRuntime()
    expect(runtime.network).toBe("testnet")
    expect(runtime.networkConfig.networkPassphrase).toBe("Test SDF Network ; September 2015")
    expect(runtime.transactionTimeout).toBe(30)
    expect(runtime.autoConnect).toEqual({ enabled: false, persistAddress: false, storage: "local" })
  })

  it("applies endpoint overrides and keeps the rest", () => {
    const runtime = createStellarRuntime({
      networkConfig: { horizonUrl: "https://horizon.example.test" },
    })
    expect(runtime.networkConfig.horizonUrl).toBe("https://horizon.example.test")
    expect(runtime.networkConfig.sorobanUrl).toBe("https://soroban-testnet.stellar.org")
  })

  it("rejects a transaction timeout that is not a positive integer", () => {
    expect(() => createStellarRuntime({ transactionTimeout: 0 })).toThrow(/positive integer/)
    expect(() => createStellarRuntime({ transactionTimeout: 1.5 })).toThrow(/positive integer/)
  })

  it("switches network, and leaves the runtime untouched on an unknown one", () => {
    const runtime = createStellarRuntime()
    runtime.switchNetwork("futurenet")
    expect(runtime.network).toBe("futurenet")
    expect(runtime.networkConfig.network).toBe("futurenet")

    expect(() => runtime.switchNetwork("moonnet" as "testnet")).toThrow(/unsupported network/)
    expect(runtime.network).toBe("futurenet")
  })
})

describe("autoConnect", () => {
  it("restores a saved session without prompting when the wallet allows it", async () => {
    let prompts = 0
    registerTestWallet(TEST_WALLET, {
      canAutoConnect: async () => true,
      connect: async network => {
        prompts += 1
        return {
          address: TESTNET_ACCOUNT,
          wallet: TEST_WALLET,
          network,
          networkPassphrase: "Test SDF Network ; September 2015",
        }
      },
    })
    localStorage.setItem("use-stellar:wallet-session", JSON.stringify({ wallet: TEST_WALLET }))

    const { runtime, destroy } = withContext(() => null, { autoConnect: true })
    await settle()
    expect(runtime.wallet).toMatchObject({ connected: true, address: TESTNET_ACCOUNT })
    // The silent path: canAutoConnect said yes, so connect ran without a prompt.
    expect(prompts).toBe(1)
    destroy()
  })

  it("leaves a wallet that would prompt disconnected, remembering which it was", async () => {
    let connects = 0
    registerTestWallet(TEST_WALLET, {
      canAutoConnect: async () => false,
      connect: async () => {
        connects += 1
        throw new Error("should not prompt")
      },
    })
    localStorage.setItem("use-stellar:wallet-session", JSON.stringify({ wallet: TEST_WALLET }))

    const { runtime, destroy } = withContext(() => null, { autoConnect: true })
    await settle()
    expect(connects).toBe(0)
    expect(runtime.wallet).toMatchObject({ connected: false, wallet: TEST_WALLET })
    destroy()
  })

  it("does nothing when autoConnect is off", async () => {
    let connects = 0
    registerTestWallet(TEST_WALLET, {
      canAutoConnect: async () => true,
      connect: async () => {
        connects += 1
        throw new Error("unexpected")
      },
    })
    localStorage.setItem("use-stellar:wallet-session", JSON.stringify({ wallet: TEST_WALLET }))

    const { runtime, destroy } = withContext(() => null)
    await settle()
    expect(connects).toBe(0)
    expect(runtime.wallet.wallet).toBeNull()
    destroy()
  })
})
