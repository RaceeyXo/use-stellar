import { renderHook, act } from "@testing-library/react"
import { Networks } from "@stellar/stellar-sdk"
import { useStellarContext } from "../context/StellarProvider"
import { manageData } from "../actions/manageData"
import { createStellarError } from "../errors"
import { useManageData } from "./useManageData"

jest.mock("../context/StellarProvider")
jest.mock("../actions/manageData")

const context = {
  network: "testnet",
  networkConfig: {
    network: "testnet",
    horizonUrl: "https://horizon-testnet.stellar.org",
    networkPassphrase: Networks.TESTNET,
  },
  wallet: { connected: true, address: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" },
  queryStore: { invalidate: jest.fn() },
  transactionTimeout: 60,
}
const action = jest.mocked(manageData)

describe("useManageData", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(useStellarContext as jest.Mock).mockReturnValue(context)
    action.mockResolvedValue({ hash: "tx-hash", status: "success" })
  })

  it("setData passes the name, value, fee and provider settings to the action", async () => {
    const { result } = renderHook(() => useManageData())
    await act(async () => {
      await result.current.setData("profile", "https://example.com", { fee: "500" })
    })
    expect(action).toHaveBeenCalledWith(
      expect.objectContaining({ transactionTimeout: 60, queryStore: context.queryStore }),
      { fee: "500", name: "profile", value: "https://example.com" }
    )
    expect(result.current.result).toEqual({ hash: "tx-hash", status: "success" })
    expect(result.current.error).toBeNull()
  })

  it("removeData sends a null value", async () => {
    const { result } = renderHook(() => useManageData())
    await act(async () => {
      await result.current.removeData("profile")
    })
    expect(action).toHaveBeenCalledWith(expect.anything(), { name: "profile", value: null })
  })

  it("stores a validation error and rethrows it", async () => {
    action.mockRejectedValue(createStellarError("VALIDATION_ERROR", "too long"))
    const { result } = renderHook(() => useManageData())
    await act(async () => {
      await expect(result.current.setData("k", "v".repeat(65))).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
      })
    })
    expect(result.current.error).toMatchObject({ code: "VALIDATION_ERROR" })
    expect(result.current.loading).toBe(false)
  })

  it("records a 504 as pending with its hash", async () => {
    action.mockRejectedValue(createStellarError("TX_TIMEOUT", undefined, { hash: "abc" }))
    const { result } = renderHook(() => useManageData())
    await act(async () => {
      await result.current.setData("k", "v").catch(() => undefined)
    })
    expect(result.current.result).toEqual({ hash: "abc", status: "pending" })
  })

  it("reset clears the state", async () => {
    action.mockRejectedValue(createStellarError("WRONG_NETWORK"))
    const { result } = renderHook(() => useManageData())
    await act(async () => {
      await result.current.setData("k", "v").catch(() => undefined)
    })
    act(() => result.current.reset())
    expect(result.current.error).toBeNull()
    expect(result.current.phase).toBe("idle")
  })
})
