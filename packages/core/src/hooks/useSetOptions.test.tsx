import { act, renderHook } from "@testing-library/react"
import { StellarError } from "../errors"
import { useSetOptions } from "./useSetOptions"

const setOptions = jest.fn()

jest.mock("../actions/setOptions", () => ({
  setOptions: (...args: unknown[]) => setOptions(...args),
  isSetOptionsSubmissionFailure: (error: unknown) =>
    Boolean((error as { isSubmissionFailure?: boolean } | null)?.isSubmissionFailure),
}))
jest.mock("../context/StellarProvider", () => ({
  useStellarContext: () => ({
    network: "testnet",
    networkConfig: { network: "testnet", horizonUrl: "https://horizon-testnet.stellar.org" },
    wallet: { connected: true, address: "GABC", wallet: "freighter", walletNetwork: "testnet" },
    queryStore: { invalidate: jest.fn() },
    transactionTimeout: 60,
  }),
}))

const OPTIONS = { thresholds: { medium: 2 } }

beforeEach(() => {
  setOptions.mockReset()
})

describe("useSetOptions", () => {
  it("passes the runtime and the options to the action and records the result", async () => {
    setOptions.mockResolvedValue({ hash: "abc", status: "success" })
    const { result } = renderHook(() => useSetOptions())

    await act(async () => {
      await expect(result.current.setOptions(OPTIONS)).resolves.toEqual({
        hash: "abc",
        status: "success",
      })
    })

    expect(setOptions).toHaveBeenCalledWith(
      expect.objectContaining({ network: "testnet", transactionTimeout: 60 }),
      OPTIONS
    )
    expect(result.current.result).toEqual({ hash: "abc", status: "success" })
    expect(result.current.phase).toBe("idle")
  })

  it("surfaces a refused lockout as an error, with no result", async () => {
    setOptions.mockRejectedValue(
      new StellarError("VALIDATION_ERROR", "This change would lock the account")
    )
    const { result } = renderHook(() => useSetOptions())

    await act(async () => {
      await expect(result.current.setOptions({ masterWeight: 0 })).resolves.toBeNull()
    })

    expect(result.current.error?.code).toBe("VALIDATION_ERROR")
    expect(result.current.result).toBeNull()
  })

  it.each(["WRONG_NETWORK", "NETWORK_ERROR", "WALLET_REQUEST_REJECTED"] as const)(
    "%s leaves no result to poll",
    async code => {
      setOptions.mockRejectedValue(new StellarError(code))
      const { result } = renderHook(() => useSetOptions())

      await act(async () => {
        await result.current.setOptions(OPTIONS)
      })

      expect(result.current.error?.code).toBe(code)
      expect(result.current.result).toBeNull()
    }
  )

  it("a 504 records the hash as a pending result", async () => {
    setOptions.mockRejectedValue(
      new StellarError("TX_TIMEOUT", undefined, { hash: "timeout-hash" })
    )
    const { result } = renderHook(() => useSetOptions())

    await act(async () => {
      await result.current.setOptions(OPTIONS)
    })

    expect(result.current.error?.code).toBe("TX_TIMEOUT")
    expect(result.current.result).toEqual({ hash: "timeout-hash", status: "pending" })
  })

  it("a submission failure records the hash as failed", async () => {
    setOptions.mockRejectedValue(
      Object.assign(new StellarError("SIGNING_FAILED", undefined, { hash: "bad" }), {
        isSubmissionFailure: true,
      })
    )
    const { result } = renderHook(() => useSetOptions())

    await act(async () => {
      await result.current.setOptions(OPTIONS)
    })

    expect(result.current.result).toEqual({ hash: "bad", status: "failed" })
    act(() => result.current.reset())
    expect(result.current.result).toBeNull()
    expect(result.current.error).toBeNull()
  })
})
