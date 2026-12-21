import { createWalletConnectionController } from "./walletConnection"
import { registerWalletAdapter, type WalletAdapter } from "../wallets"
import type { WalletState, WalletType } from "../types"

// #558: an adapter's disconnect may throw or return a promise that rejects.
// Neither may escape as an unhandled rejection, and local state is cleared at
// once without waiting for the wallet.

/** Testnet-only address. */
const ADDRESS = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const TYPE = "disconnect-test" as WalletType

const disconnect = jest.fn()
registerWalletAdapter(
  {
    metadata: { type: TYPE, name: "Disconnect test", supported: true },
    isAvailable: async () => true,
    connect: jest.fn(),
    disconnect,
    getNetworkDetails: jest.fn(),
    signTransaction: jest.fn(),
  } as unknown as WalletAdapter,
  { override: true }
)

function connectedController() {
  let state: WalletState = {
    connected: true,
    connecting: false,
    address: ADDRESS,
    network: "testnet",
    wallet: TYPE,
    walletName: "Disconnect test",
    error: null,
    walletNetwork: "testnet",
    walletNetworkPassphrase: "Test SDF Network ; September 2015",
  }
  const controller = createWalletConnectionController(
    () => ({
      network: "testnet",
      autoConnect: { enabled: false, persistAddress: false, storage: "local" },
      canConnectWallet: true,
      isServer: false,
      platformKind: "web",
    }),
    () => state,
    update => {
      state = typeof update === "function" ? update(state) : update
    },
    () => undefined
  )
  return { controller, state: () => state }
}

describe("disconnect with a failing wallet (#558)", () => {
  const unhandled = jest.fn()
  beforeAll(() => process.on("unhandledRejection", unhandled))
  afterAll(() => process.off("unhandledRejection", unhandled))
  beforeEach(() => {
    unhandled.mockClear()
    disconnect.mockReset()
  })

  /** Lets a rejected promise reach the unhandled-rejection hook if nothing caught it. */
  const settle = () => new Promise(resolve => setTimeout(resolve, 0))

  it("swallows a rejected promise and clears state at once", async () => {
    let reject!: (error: Error) => void
    disconnect.mockReturnValue(new Promise((_, r) => (reject = r)))
    const { controller, state } = connectedController()

    controller.disconnect()
    // Cleared before the wallet answers.
    expect(state().connected).toBe(false)
    expect(state().address).toBeNull()

    reject(new Error("bridge closed"))
    await settle()
    expect(unhandled).not.toHaveBeenCalled()
  })

  it("handles a synchronous throw and clears state", async () => {
    disconnect.mockImplementation(() => {
      throw new Error("not connected")
    })
    const { controller, state } = connectedController()

    expect(() => controller.disconnect()).not.toThrow()
    expect(state().connected).toBe(false)
    await settle()
    expect(unhandled).not.toHaveBeenCalled()
  })
})
