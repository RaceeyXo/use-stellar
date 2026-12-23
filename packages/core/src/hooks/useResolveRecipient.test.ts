import { renderHook, act } from "@testing-library/react"
import { Networks } from "@stellar/stellar-sdk"
import { useStellarContext } from "../context/StellarProvider"
import { resolveRecipient } from "../queries/recipient"
import { createStellarError } from "../errors"
import { useResolveRecipient } from "./useResolveRecipient"
import type { ResolvedRecipient } from "../types"

jest.mock("../context/StellarProvider")
jest.mock("../queries/recipient", () => ({
  ...jest.requireActual("../queries/recipient"),
  resolveRecipient: jest.fn(),
}))

const ACCOUNT = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const OTHER = "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS"
const CONTRACT = "CAEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQTD2L"
const networkConfig = {
  network: "testnet",
  horizonUrl: "https://horizon-testnet.stellar.org",
  networkPassphrase: Networks.TESTNET,
}
const resolve = jest.mocked(resolveRecipient)

function account(address: string): ResolvedRecipient {
  return { input: address, kind: "account", destination: address, accountId: address, exists: true }
}

/** A promise the test settles by hand, to control which answer lands first. */
function deferred<T>() {
  let settle!: (value: T) => void
  const promise = new Promise<T>(resolvePromise => (settle = resolvePromise))
  return { promise, settle }
}

describe("useResolveRecipient", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    ;(useStellarContext as jest.Mock).mockReturnValue({ network: "testnet", networkConfig })
  })
  afterEach(() => jest.useRealTimers())

  it("is idle without input", () => {
    const { result } = renderHook(() => useResolveRecipient())
    expect(result.current).toEqual({ recipient: null, kind: null, loading: false, error: null })
    expect(resolve).not.toHaveBeenCalled()
  })

  it("waits for the delay, then resolves once for the last input", async () => {
    resolve.mockImplementation(async (_config, { input }) => account(input))
    const { result, rerender } = renderHook(({ input }) => useResolveRecipient({ input }), {
      initialProps: { input: "G" },
    })
    rerender({ input: OTHER })
    rerender({ input: ACCOUNT })
    expect(result.current.kind).toBe("account")
    expect(result.current.loading).toBe(true)

    await act(async () => {
      await jest.advanceTimersByTimeAsync(299)
    })
    expect(resolve).not.toHaveBeenCalled()

    await act(async () => {
      await jest.advanceTimersByTimeAsync(1)
    })
    expect(resolve).toHaveBeenCalledTimes(1)
    expect(resolve).toHaveBeenCalledWith(networkConfig, { input: ACCOUNT }, expect.anything())
    expect(result.current.recipient).toEqual(account(ACCOUNT))
    expect(result.current.loading).toBe(false)
  })

  it("never lets a slow answer for old input replace a newer one", async () => {
    const slow = deferred<ResolvedRecipient>()
    const fast = deferred<ResolvedRecipient>()
    resolve.mockImplementation((_config, { input }) =>
      input === OTHER ? slow.promise : fast.promise
    )
    const { result, rerender } = renderHook(
      ({ input }) => useResolveRecipient({ input, debounceMs: 10 }),
      { initialProps: { input: OTHER } }
    )
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10)
    })
    rerender({ input: ACCOUNT })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10)
    })
    expect(resolve).toHaveBeenCalledTimes(2)

    await act(async () => {
      fast.settle(account(ACCOUNT))
    })
    await act(async () => {
      slow.settle(account(OTHER))
    })
    expect(result.current.recipient).toEqual(account(ACCOUNT))
  })

  it("reports a contract address as an error", async () => {
    resolve.mockRejectedValue(
      createStellarError("VALIDATION_ERROR", `${CONTRACT} is a contract address.`)
    )
    const { result } = renderHook(() => useResolveRecipient({ input: CONTRACT }))
    expect(result.current.kind).toBe("contract")
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300)
    })
    expect(result.current.recipient).toBeNull()
    expect(result.current.error).toMatchObject({ code: "VALIDATION_ERROR" })
    expect(result.current.loading).toBe(false)
  })

  it("clears the previous answer as soon as the input changes", async () => {
    resolve.mockImplementation(async (_config, { input }) => account(input))
    const { result, rerender } = renderHook(({ input }) => useResolveRecipient({ input }), {
      initialProps: { input: ACCOUNT },
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300)
    })
    expect(result.current.recipient).not.toBeNull()
    rerender({ input: "nonsense" })
    expect(result.current.recipient).toBeNull()
    expect(result.current.kind).toBe("invalid")
  })
})
