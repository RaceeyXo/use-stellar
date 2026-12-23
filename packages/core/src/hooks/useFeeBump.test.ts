import { renderHook, act } from "@testing-library/react"
import { Networks } from "@stellar/stellar-sdk"
import { useStellarContext } from "../context/StellarProvider"
import { feeBump } from "../actions/feeBump"
import { createStellarError } from "../errors"
import { useFeeBump } from "./useFeeBump"

jest.mock("../context/StellarProvider")
jest.mock("../actions/feeBump")

const context = {
  network: "testnet",
  networkConfig: {
    network: "testnet",
    horizonUrl: "https://horizon-testnet.stellar.org",
    networkPassphrase: Networks.TESTNET,
  },
  wallet: { connected: true, address: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" },
  queryStore: { invalidate: jest.fn() },
  transactionTimeout: 30,
}
const action = jest.mocked(feeBump)

describe("useFeeBump", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(useStellarContext as jest.Mock).mockReturnValue(context)
  })

  it("returns and stores both hashes", async () => {
    action.mockResolvedValue({ hash: "outer", innerHash: "inner", status: "success" })
    const { result } = renderHook(() => useFeeBump())
    await act(async () => {
      await expect(result.current.feeBump({ innerXdr: "AAAA", fee: "500" })).resolves.toEqual({
        hash: "outer",
        innerHash: "inner",
        status: "success",
      })
    })
    expect(action).toHaveBeenCalledWith(expect.objectContaining({ wallet: context.wallet }), {
      innerXdr: "AAAA",
      fee: "500",
    })
    expect(result.current.result?.innerHash).toBe("inner")
  })

  it("records a 504 as pending with both hashes", async () => {
    action.mockRejectedValue(
      Object.assign(createStellarError("TX_TIMEOUT", undefined, { hash: "outer" }), {
        innerHash: "inner",
      })
    )
    const { result } = renderHook(() => useFeeBump())
    await act(async () => {
      await result.current.feeBump({ innerXdr: "AAAA" }).catch(() => undefined)
    })
    expect(result.current.result).toEqual({ hash: "outer", innerHash: "inner", status: "pending" })
    expect(result.current.error).toMatchObject({ code: "TX_TIMEOUT" })
  })

  it("stores FEE_TOO_LOW and rethrows it", async () => {
    action.mockRejectedValue(createStellarError("FEE_TOO_LOW"))
    const { result } = renderHook(() => useFeeBump())
    await act(async () => {
      await expect(result.current.feeBump({ innerXdr: "AAAA", fee: "1" })).rejects.toMatchObject({
        code: "FEE_TOO_LOW",
      })
    })
    expect(result.current.error).toMatchObject({ code: "FEE_TOO_LOW" })
    expect(result.current.loading).toBe(false)
  })
})
