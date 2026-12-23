import { afterEach, describe, expect, it } from "vitest"
import { useWallet } from "../../src/index.js"
import {
  TESTNET_ACCOUNT,
  TESTNET_PASSPHRASE,
  registerTestWallet,
  settle,
  withContext,
} from "../helpers.js"

const WALLET = "svelte-wallet-test"

afterEach(() => {
  document.body.innerHTML = ""
  localStorage.clear()
})

describe("useWallet", () => {
  it("connects with a mocked adapter and sets the full wallet state", async () => {
    registerTestWallet(WALLET)
    const { value: wallet, destroy } = withContext(() => useWallet())
    expect(wallet.connected).toBe(false)

    const pending = wallet.connect(WALLET)
    expect(wallet.connecting).toBe(true)
    await pending
    await settle()

    expect(wallet.connected).toBe(true)
    expect(wallet.connecting).toBe(false)
    expect(wallet.address).toBe(TESTNET_ACCOUNT)
    expect(wallet.walletName).toBe(`Test wallet ${WALLET}`)
    expect(wallet.error).toBeNull()
    expect(wallet.state).toMatchObject({
      network: "testnet",
      wallet: WALLET,
      walletNetwork: "testnet",
      walletNetworkPassphrase: TESTNET_PASSPHRASE,
    })

    wallet.disconnect()
    expect(wallet.connected).toBe(false)
    expect(wallet.address).toBeNull()
    destroy()
  })

  it("reports a refusal in the wallet as WALLET_REQUEST_REJECTED", async () => {
    registerTestWallet(WALLET, {
      connect: async () => {
        throw new Error("User rejected the request")
      },
    })
    const { value: wallet, destroy } = withContext(() => useWallet())
    await wallet.connect(WALLET)
    await settle()

    expect(wallet.connected).toBe(false)
    expect(wallet.connecting).toBe(false)
    expect(wallet.error?.code).toBe("WALLET_REQUEST_REJECTED")
    destroy()
  })

  it("lists only the registered wallets that answer as installed", async () => {
    registerTestWallet(WALLET)
    registerTestWallet("svelte-wallet-missing", { isAvailable: async () => false })
    const { value: wallet, destroy } = withContext(() => useWallet())
    await settle()

    const ids = wallet.availableWallets.map(metadata => metadata.type)
    expect(ids).toContain(WALLET)
    expect(ids).not.toContain("svelte-wallet-missing")
    destroy()
  })

  it("shares one connection between every component under a context", async () => {
    registerTestWallet(WALLET)
    const { runtime, value: wallet, destroy } = withContext(() => useWallet())
    await runtime.connect(WALLET)
    await settle()
    expect(wallet.address).toBe(TESTNET_ACCOUNT)
    destroy()
  })

  it("restores a session on reload without prompting", async () => {
    registerTestWallet(WALLET, { canAutoConnect: async () => true })
    // A first visit connects and, with autoConnect, saves the session.
    const first = withContext(() => useWallet(), { autoConnect: true })
    await first.value.connect(WALLET)
    await settle()
    first.destroy()
    expect(localStorage.getItem("use-stellar:wallet-session")).toContain(WALLET)

    // The reload: a fresh context restores it, after the wallet confirms it
    // can reconnect silently. A wallet that would prompt is covered in
    // runtime.svelte.test.ts: it is left disconnected.
    const silentChecks: string[] = []
    registerTestWallet(WALLET, {
      canAutoConnect: async network => {
        silentChecks.push(String(network))
        return true
      },
    })
    const second = withContext(() => useWallet(), { autoConnect: true })
    await settle()
    expect(silentChecks).toEqual(["testnet"])
    expect(second.value.connected).toBe(true)
    expect(second.value.address).toBe(TESTNET_ACCOUNT)
    second.destroy()
  })
})
