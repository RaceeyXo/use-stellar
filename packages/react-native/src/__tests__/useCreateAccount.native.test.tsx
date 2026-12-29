import { mockHorizonServer, TESTNET_ADDRESS_B } from "@stellar/stellar-sdk"
import { useCreateAccount } from "../index"
import { act, renderHookWithStellar, setAppState, setOnline } from "../test-utils"
import { assertNoDomGlobals } from "../test-utils/platform"

// `useCreateAccount` is imperative: it builds, signs and submits a transaction only
// when `createAccount()` is called, so there is no load to await and nothing to
// refetch. Horizon is the SDK mock, so nothing touches the network.
const OPTIONS = { destination: TESTNET_ADDRESS_B, startingBalance: "5" }

describe("useCreateAccount on React Native", () => {
  it("starts idle and returns the web hook shape", async () => {
    assertNoDomGlobals()

    const { result, unmount } = await renderHookWithStellar(() => useCreateAccount())

    expect(result.current).toMatchObject({ loading: false, error: null, result: null })
    expect(typeof result.current.createAccount).toBe("function")
    expect(typeof result.current.reset).toBe("function")
    await unmount()
  })

  it("makes no Horizon request on its own, including across AppState changes", async () => {
    const { result, unmount } = await renderHookWithStellar(() => useCreateAccount())

    await act(async () => setAppState("background"))
    await act(async () => setAppState("active"))
    await act(async () => {
      await Promise.resolve()
    })

    expect(mockHorizonServer.loadAccount).not.toHaveBeenCalled()
    expect(mockHorizonServer.submitTransaction).not.toHaveBeenCalled()
    expect(result.current.result).toBeNull()
    await unmount()
  })

  // #735: this hook used to reject with "SSR not supported" on native, because it
  // gated on isBrowser(). It now reaches the wallet check like every other write.
  it("rejects with WALLET_NOT_CONNECTED when no wallet is connected", async () => {
    const { result, unmount } = await renderHookWithStellar(() => useCreateAccount())

    await act(async () => {
      await expect(result.current.createAccount(OPTIONS)).rejects.toMatchObject({
        code: "WALLET_NOT_CONNECTED",
      })
    })

    expect(result.current.error?.code).toBe("WALLET_NOT_CONNECTED")
    await unmount()
  })

  // Desired native behaviour: fail fast while NetInfo reports offline, never queue.
  // The action has this check (`onlineManager`), but it runs after the wallet
  // check, which a bare provider cannot satisfy, so this still reports
  // WALLET_NOT_CONNECTED. platformGuard.native.test.tsx covers a connected wallet.
  it.failing("fails fast while NetInfo reports offline and starts no request", async () => {
    const { result, unmount } = await renderHookWithStellar(() => useCreateAccount())
    await act(async () => setOnline(false))

    await act(async () => {
      await result.current.createAccount(OPTIONS).catch(() => undefined)
    })

    expect(result.current.error?.code).toBe("NETWORK_OFFLINE")
    expect(mockHorizonServer.loadAccount).not.toHaveBeenCalled()
    await unmount()
  })

  it("reset() returns the hook to idle", async () => {
    const { result, unmount } = await renderHookWithStellar(() => useCreateAccount())

    await act(async () => {
      await result.current.createAccount(OPTIONS).catch(() => undefined)
    })

    await act(async () => result.current.reset())
    expect(result.current).toMatchObject({ loading: false, error: null, result: null })
    await unmount()
  })
})
