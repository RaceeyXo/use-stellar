import { act, renderHook } from "@testing-library/react"
import { useStellarContext } from "../context/StellarProvider"
import { restoreContractData } from "../actions/sorobanRestore"
import { createStellarError } from "../errors"
import { useSorobanRestore } from "./useSorobanRestore"

jest.mock("../context/StellarProvider")
jest.mock("../actions/sorobanRestore")

const action = restoreContractData as jest.Mock
const archived = createStellarError("RESTORE_PREAMBLE_REQUIRED")

describe("useSorobanRestore", () => {
  beforeEach(() => {
    jest.resetAllMocks()
    ;(useStellarContext as jest.Mock).mockReturnValue({ network: "testnet" })
  })

  it("restores only when asked, and exposes the result", async () => {
    const outcome = { hash: "h", status: "success" }
    action.mockResolvedValue(outcome)
    const { result } = renderHook(() => useSorobanRestore())
    expect(action).not.toHaveBeenCalled()

    await act(async () => {
      await result.current.restore(archived, { fee: "500" })
    })
    expect(action).toHaveBeenCalledWith(expect.anything(), archived, { fee: "500" })
    expect(result.current).toMatchObject({ result: outcome, error: null, loading: false })
  })

  it("exposes a failure, and a timeout as pending", async () => {
    action.mockRejectedValue(createStellarError("TX_TIMEOUT", undefined, { hash: "h" }))
    const { result } = renderHook(() => useSorobanRestore())
    await act(async () => {
      await result.current.restore(archived).catch(() => undefined)
    })
    expect(result.current.error?.code).toBe("TX_TIMEOUT")
    expect(result.current.result).toEqual({ hash: "h", status: "pending" })
  })
})
