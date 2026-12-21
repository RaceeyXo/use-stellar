import React, { StrictMode, useState, type ReactNode } from "react"
import { act, render, renderHook, waitFor } from "@testing-library/react"
import { StellarProvider } from "./StellarProvider"
import { useWallet } from "../hooks/useWallet"
import { registerWalletAdapter, NETWORK_PASSPHRASES } from "../wallets"
import type { WalletAdapter, WalletChange } from "../wallets"
import type { StellarNetwork, WalletType } from "../types"
import { WALLET_SESSION_STORAGE_KEY } from "../runtime/walletSession"

// #550 and #551: the wallet lifecycle is owned once by the provider, and the
// provider network is the source of truth for mismatch checks.

/** Testnet-only address. */
const ADDRESS = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const TYPE = "lifecycle-test" as WalletType

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
}
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => (resolve = r))
  return { promise, resolve }
}

let walletOn: StellarNetwork = "testnet"
let pendingConnects: Deferred<string>[] = []
let listeners: ((change: WalletChange) => void)[] = []

const adapter = {
  metadata: { type: TYPE, name: "Lifecycle", supported: true },
  isAvailable: jest.fn(async () => true),
  canAutoConnect: jest.fn(async () => true),
  connect: jest.fn(async (network: StellarNetwork) => {
    const next = deferred<string>()
    pendingConnects.push(next)
    const address = await next.promise
    return {
      address,
      wallet: TYPE,
      network,
      networkPassphrase: NETWORK_PASSPHRASES[network as "testnet"],
    }
  }),
  getNetworkDetails: jest.fn(async () => ({
    network: walletOn,
    networkPassphrase: NETWORK_PASSPHRASES[walletOn as "testnet"],
  })),
  signTransaction: jest.fn(),
  subscribe: jest.fn((listener: (change: WalletChange) => void) => {
    listeners.push(listener)
    return () => {
      listeners = listeners.filter(l => l !== listener)
    }
  }),
} as unknown as WalletAdapter & {
  connect: jest.Mock
  subscribe: jest.Mock
  getNetworkDetails: jest.Mock
  canAutoConnect: jest.Mock
}

registerWalletAdapter(adapter, { override: true })

/** Resolves the oldest pending connect with an address. */
async function finishConnect(index: number, address = ADDRESS) {
  await waitFor(() => expect(pendingConnects.length).toBeGreaterThan(index))
  await act(async () => {
    pendingConnects[index]!.resolve(address)
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  walletOn = "testnet"
  pendingConnects = []
  listeners = []
  localStorage.clear()
})

describe("wallet lifecycle in the provider (#550)", () => {
  it("restores once and subscribes once for three useWallet() components", async () => {
    localStorage.setItem(WALLET_SESSION_STORAGE_KEY, JSON.stringify({ wallet: TYPE }))
    const seen: ReturnType<typeof useWallet>[] = []
    function Consumer() {
      seen.push(useWallet())
      return null
    }
    render(
      <StellarProvider network="testnet" autoConnect>
        <Consumer />
        <Consumer />
        <Consumer />
      </StellarProvider>
    )

    await finishConnect(0)
    await waitFor(() => expect(seen[seen.length - 1]!.connected).toBe(true))

    expect(adapter.canAutoConnect).toHaveBeenCalledTimes(1)
    expect(adapter.connect).toHaveBeenCalledTimes(1)
    expect(adapter.subscribe).toHaveBeenCalledTimes(1)
    expect(listeners).toHaveLength(1)
  })

  it("finishes a connect after the component that started it unmounts", async () => {
    let connectFromModal: (() => Promise<void>) | null = null
    let state: ReturnType<typeof useWallet> | null = null
    function Modal() {
      connectFromModal = () => useWalletRef.current!.connect(TYPE)
      return null
    }
    const useWalletRef: { current: ReturnType<typeof useWallet> | null } = { current: null }
    function Status() {
      state = useWallet()
      useWalletRef.current = state
      return null
    }
    function App() {
      const [open, setOpen] = useState(true)
      closeModal = () => setOpen(false)
      return (
        <>
          <Status />
          {open && <Modal />}
        </>
      )
    }
    let closeModal = () => {}
    render(
      <StellarProvider network="testnet">
        <App />
      </StellarProvider>
    )

    let pending!: Promise<void>
    act(() => {
      pending = connectFromModal!()
    })
    act(() => closeModal())
    await finishConnect(0)
    await act(() => pending)

    expect(state!.connected).toBe(true)
    expect(state!.connecting).toBe(false)
    expect(state!.address).toBe(ADDRESS)
  })

  it("ends two overlapping connects in the state of the last one", async () => {
    const SECOND = "GCEZWKCA5VLDNRLN3RPRJMRZOX3Z6G5CHCGSNFHEYVXM3XOJMDS674JZ"
    const { result } = renderHook(() => useWallet(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <StellarProvider network="testnet">{children}</StellarProvider>
      ),
    })

    let first!: Promise<void>, second!: Promise<void>
    act(() => {
      first = result.current.connect(TYPE)
      second = result.current.connect(TYPE)
    })
    await finishConnect(1, SECOND)
    await finishConnect(0, ADDRESS) // the older one resolves last
    await act(async () => {
      await Promise.all([first, second])
    })

    expect(result.current.address).toBe(SECOND)
    expect(result.current.connecting).toBe(false)
  })

  it("keeps connect stable across renders", async () => {
    const { result, rerender } = renderHook(() => useWallet(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <StellarProvider network="testnet">{children}</StellarProvider>
      ),
    })
    const connect = result.current.connect
    rerender()
    expect(result.current.connect).toBe(connect)
  })

  it("works in StrictMode: one live subscription after restore", async () => {
    localStorage.setItem(WALLET_SESSION_STORAGE_KEY, JSON.stringify({ wallet: TYPE }))
    const { result } = renderHook(() => useWallet(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <StrictMode>
          <StellarProvider network="testnet" autoConnect>
            {children}
          </StellarProvider>
        </StrictMode>
      ),
    })

    // StrictMode replays effects; the cancelled restore must not connect.
    await finishConnect(0)
    await waitFor(() => expect(result.current.connected).toBe(true))
    expect(listeners).toHaveLength(1)
  })
})

describe("provider network is the source of truth (#551)", () => {
  function setup() {
    let setNetwork: (network: StellarNetwork) => void = () => {}
    function Wrapper({ children }: { children: ReactNode }) {
      const [network, set] = useState<StellarNetwork>("testnet")
      setNetwork = set
      return <StellarProvider network={network}>{children}</StellarProvider>
    }
    const hook = renderHook(() => useWallet(), { wrapper: Wrapper })
    return { ...hook, switchTo: (network: StellarNetwork) => act(() => setNetwork(network)) }
  }

  it("reports a mismatch when the app switches networks, and clears it on switching back", async () => {
    const { result, switchTo } = setup()
    let pending!: Promise<void>
    act(() => {
      pending = result.current.connect(TYPE)
    })
    await finishConnect(0)
    await act(() => pending)
    expect(result.current.isNetworkMismatch).toBe(false)

    switchTo("futurenet")
    await waitFor(() => expect(result.current.network).toBe("futurenet"))
    expect(result.current.isNetworkMismatch).toBe(true)
    // Re-read without a prompt: getNetworkDetails, never connect.
    await waitFor(() => expect(adapter.getNetworkDetails).toHaveBeenLastCalledWith("futurenet"))
    expect(adapter.connect).toHaveBeenCalledTimes(1)

    switchTo("testnet")
    await waitFor(() => expect(result.current.isNetworkMismatch).toBe(false))
  })

  it("follows a network change reported by the wallet", async () => {
    const { result } = setup()
    let pending!: Promise<void>
    act(() => {
      pending = result.current.connect(TYPE)
    })
    await finishConnect(0)
    await act(() => pending)

    act(() => {
      listeners.forEach(l =>
        l({
          address: ADDRESS,
          network: "futurenet",
          networkPassphrase: NETWORK_PASSPHRASES.futurenet,
        } as WalletChange)
      )
    })
    expect(result.current.isNetworkMismatch).toBe(true)
  })
})
