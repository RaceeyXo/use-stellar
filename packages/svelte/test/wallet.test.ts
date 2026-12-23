import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { flushSync } from "svelte"
import { useWallet } from "../wallet.svelte.js"

const TESTNET_ADDRESS =
  "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"

type Listener = (state: MockWalletState) => void

interface MockWalletState {
  address: string | null
  connected: boolean
  connecting: boolean
  walletName: string | null
  error: { code: string; message: string } | null
}

let currentState: MockWalletState
let listeners: Set<Listener>
const mockConnect = vi.fn()
const mockDisconnect = vi.fn()
const mockRestoreSession = vi.fn()
const mockCanAutoConnect = vi.fn(() => true)

vi.mock("use-stellar/core", () => ({
  canAutoConnect: (...args: unknown[]) => mockCanAutoConnect(...args),
  getAvailableWallets: () => [
    { id: "freighter", name: "Freighter", installed: true },
  ],
  createWalletController: () => ({
    getState: () => currentState,
    subscribe: (fn: Listener) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    connect: (id: string) => mockConnect(id),
    disconnect: () => mockDisconnect(),
    restoreSession: () => mockRestoreSession(),
  }),
}))

function emit(patch: Partial<MockWalletState>): void {
  currentState = { ...currentState, ...patch }
  for (const fn of listeners) fn(currentState)
}

describe("useWallet (testnet)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listeners = new Set()
    currentState = {
      address: null,
      connected: false,
      connecting: false,
      walletName: null,
      error: null,
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("connects with a mocked adapter and sets full wallet state", async () => {
    mockConnect.mockImplementationOnce(async () => {
      emit({ connecting: true, error: null })
      emit({
        address: TESTNET_ADDRESS,
        connected: true,
        connecting: false,
        walletName: "Freighter",
        error: null,
      })
    })

    let wallet!: ReturnType<typeof useWallet>
    const cleanup = $effect.root(() => {
      wallet = useWallet({ network: "testnet" })
    })

    flushSync()
    await wallet.connect("freighter")

    expect(mockConnect).toHaveBeenCalledWith("freighter")
    expect(wallet.connected).toBe(true)
    expect(wallet.connecting).toBe(false)
    expect(wallet.address).toBe(TESTNET_ADDRESS)
    expect(wallet.walletName).toBe("Freighter")
    expect(wallet.error).toBeNull()

    cleanup()
  })

  it("sets WALLET_REQUEST_REJECTED error when user rejects connection", async () => {
    mockConnect.mockImplementationOnce(async () => {
      emit({
        address: null,
        connected: false,
        connecting: false,
        walletName: null,
        error: {
          code: "WALLET_REQUEST_REJECTED",
          message: "User rejected the connection request",
        },
      })
    })

    let wallet!: ReturnType<typeof useWallet>
    const cleanup = $effect.root(() => {
      wallet = useWallet({ network: "testnet" })
    })

    flushSync()
    await wallet.connect("freighter")

    expect(wallet.connected).toBe(false)
    expect(wallet.error?.code).toBe("WALLET_REQUEST_REJECTED")

    cleanup()
  })

  it("restores session on reload without prompting when autoConnect is enabled", async () => {
    mockRestoreSession.mockImplementationOnce(async () => {
      emit({
        address: TESTNET_ADDRESS,
        connected: true,
        connecting: false,
        walletName: "Freighter",
        error: null,
      })
    })

    let wallet!: ReturnType<typeof useWallet>
    const cleanup = $effect.root(() => {
      wallet = useWallet({ network: "testnet", autoConnect: true })
    })

    flushSync()
    await vi.waitFor(() => {
      expect(wallet.connected).toBe(true)
    })

    expect(mockCanAutoConnect).toHaveBeenCalledWith("testnet")
    expect(mockRestoreSession).toHaveBeenCalledTimes(1)
    expect(mockConnect).not.toHaveBeenCalled()
    expect(wallet.address).toBe(TESTNET_ADDRESS)

    cleanup()
  })
})
