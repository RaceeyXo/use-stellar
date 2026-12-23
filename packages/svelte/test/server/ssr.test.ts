/**
 * SvelteKit renders on the server, where module state is shared by every
 * request. These renders use `svelte/server`, as SvelteKit does, and check
 * that a server render makes no network call, touches no wallet, and that
 * two requests never share a runtime.
 */
import { Horizon, rpc, StrKey } from "@stellar/stellar-sdk"
import { render } from "svelte/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { registerWalletAdapter, type WalletAdapter } from "use-stellar/core"
import type { StellarRuntime } from "../../src/index.js"
import SsrPage from "../fixtures/SsrPage.svelte"

const CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 9))

let fetchSpy: ReturnType<typeof vi.fn>
let walletCalls: string[]

beforeEach(() => {
  fetchSpy = vi.fn(async () => {
    throw new Error("no network on the server")
  })
  vi.stubGlobal("fetch", fetchSpy)
  for (const method of ["simulateTransaction", "getEvents", "getLatestLedger"] as const) {
    vi.spyOn(rpc.Server.prototype, method).mockRejectedValue(
      new Error(`rpc.${method} on the server`)
    )
  }
  for (const method of ["loadAccount", "fetchBaseFee", "submitTransaction"] as const) {
    vi.spyOn(Horizon.Server.prototype, method).mockRejectedValue(
      new Error(`horizon.${method} on the server`)
    )
  }

  // A wallet that records any call made to it.
  walletCalls = []
  const record =
    (name: string) =>
    async (..._args: unknown[]): Promise<never> => {
      walletCalls.push(name)
      throw new Error(`${name} on the server`)
    }
  const adapter: WalletAdapter = {
    metadata: { type: "svelte-ssr-test", name: "SSR test", supported: true, platforms: ["web"] },
    isAvailable: record("isAvailable"),
    connect: record("connect"),
    getNetworkDetails: record("getNetworkDetails"),
    signTransaction: record("signTransaction"),
    canAutoConnect: record("canAutoConnect"),
    disconnect: record("disconnect"),
  }
  registerWalletAdapter(adapter, { override: true })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderPage(options: Record<string, unknown> = {}) {
  let runtime!: StellarRuntime
  const { body } = render(SsrPage, {
    props: { options, contractId: CONTRACT, expose: value => (runtime = value) },
  })
  return { body, runtime }
}

describe("server rendering", () => {
  it("renders every API with no network call and no wallet call", async () => {
    const { body } = renderPage({ network: "testnet", autoConnect: true })
    // Anything scheduled during render would run here.
    await new Promise(resolve => setTimeout(resolve, 20))

    expect(body).toContain('<p id="network">testnet</p>')
    expect(body).toContain('<p id="wallet">disconnected</p>')
    expect(body).toContain('<p id="read">null</p>')
    expect(body).toContain('<p id="events">0</p>')
    expect(body).toContain('<p id="payment">idle</p>')

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(rpc.Server.prototype.simulateTransaction).not.toHaveBeenCalled()
    expect(rpc.Server.prototype.getEvents).not.toHaveBeenCalled()
    expect(Horizon.Server.prototype.loadAccount).not.toHaveBeenCalled()
    expect(walletCalls).toEqual([])
  })

  it("refuses to connect a wallet on the server, without calling it", async () => {
    const { runtime } = renderPage()
    await runtime.connect("svelte-ssr-test")
    expect(walletCalls).toEqual([])
    expect(runtime.wallet.connected).toBe(false)
    expect(runtime.wallet.error?.message).toMatch(/only available in the browser/)
  })

  it("gives concurrent renders independent runtimes", async () => {
    const [first, second] = await Promise.all([
      Promise.resolve().then(() => renderPage({ network: "testnet" })),
      Promise.resolve().then(() => renderPage({ network: "futurenet" })),
    ])
    expect(first.body).toContain('<p id="network">testnet</p>')
    expect(second.body).toContain('<p id="network">futurenet</p>')
    expect(first.runtime).not.toBe(second.runtime)
    expect(first.runtime.queryStore).not.toBe(second.runtime.queryStore)

    // State written by one request is invisible to the other.
    first.runtime.queryStore.setData(["probe"], "request one")
    expect(second.runtime.queryStore.getSnapshot(["probe"])).toBeUndefined()
    first.runtime.switchNetwork("futurenet")
    const third = renderPage({ network: "testnet" })
    expect(third.body).toContain('<p id="network">testnet</p>')
  })
})
