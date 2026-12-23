// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { render } from "svelte/server"
import { createStellarSvelte } from "../index.js"
import { useWallet } from "../wallet.svelte.js"

const fetchSpy = vi.fn()

describe("SvelteKit SSR safety and per-request isolation (testnet)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("fetch", fetchSpy)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("makes zero network calls and touches no wallet adapter during SSR", () => {
    const adapterConnect = vi.fn()
    const adapterGetPublicKey = vi.fn()

    const mockAdapter = {
      id: "mock-wallet",
      name: "Mock Wallet",
      isAvailable: vi.fn(() => true),
      connect: adapterConnect,
      getPublicKey: adapterGetPublicKey,
      disconnect: vi.fn(),
      signTransaction: vi.fn(),
    }

    // Minimal Svelte 5 server component function compatible with svelte/server render()
    const TestComponent = ($$payload: { out: string }) => {
      const runtime = createStellarSvelte({ network: "testnet" })
      const wallet = useWallet({
        network: runtime.network,
        adapters: [mockAdapter as never],
        autoConnect: true,
      })

      $$payload.out += `<div data-network="${runtime.network}" data-connected="${String(wallet.connected)}"></div>`
    }

    const result = render(TestComponent as never)

    expect(result.body).toContain('data-network="testnet"')
    expect(result.body).toContain('data-connected="false"')
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(adapterConnect).not.toHaveBeenCalled()
    expect(adapterGetPublicKey).not.toHaveBeenCalled()
  })

  it("isolates runtimes across two concurrent SSR renders", async () => {
    const seenRuntimes = new Set<object>()

    const makeRequestComponent = (requestId: string) => ($$payload: { out: string }) => {
      const runtime = createStellarSvelte({ network: "testnet" })
      seenRuntimes.add(runtime)
      $$payload.out += `<span data-req="${requestId}" data-net="${runtime.network}"></span>`
    }

    const [resA, resB] = await Promise.all([
      Promise.resolve().then(() => render(makeRequestComponent("req-A") as never)),
      Promise.resolve().then(() => render(makeRequestComponent("req-B") as never)),
    ])

    expect(resA.body).toContain('data-req="req-A"')
    expect(resB.body).toContain('data-req="req-B"')
    expect(resA.body).not.toContain('data-req="req-B"')
    expect(resB.body).not.toContain('data-req="req-A"')

    // Each render must receive its own distinct runtime instance
    expect(seenRuntimes.size).toBe(2)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
