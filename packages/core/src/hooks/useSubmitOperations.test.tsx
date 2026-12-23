import { act, renderHook } from "@testing-library/react"
import { useStellarContext } from "../context/StellarProvider"
import { submitOperations } from "../actions/submitOperations"
import { createStellarError } from "../errors"
import { useSubmitOperations } from "./useSubmitOperations"

jest.mock("../context/StellarProvider")
jest.mock("../actions/submitOperations")

const context = { network: "testnet", networkConfig: {}, wallet: {}, transactionTimeout: 60 }
const action = submitOperations as jest.Mock

describe("useSubmitOperations", () => {
  beforeEach(() => {
    jest.resetAllMocks()
    ;(useStellarContext as jest.Mock).mockReturnValue(context)
  })

  it("passes the provider's runtime to the action and exposes the result", async () => {
    const outcome = { hash: "h", status: "success" }
    action.mockResolvedValue(outcome)
    const { result } = renderHook(() => useSubmitOperations())
    await act(async () => {
      await result.current.submit({ operations: [] })
    })
    expect(action.mock.calls[0][0]).toMatchObject({ network: "testnet", transactionTimeout: 60 })
    expect(result.current).toMatchObject({ result: outcome, error: null, loading: false })

    act(() => result.current.reset())
    expect(result.current.result).toBeNull()
  })

  it("keeps the failed operation on the error", async () => {
    const failure = Object.assign(createStellarError("INSUFFICIENT_BALANCE"), {
      operationIndex: 1,
      operationCode: "op_underfunded",
    })
    action.mockRejectedValue(failure)
    const { result } = renderHook(() => useSubmitOperations())
    await act(async () => {
      await expect(result.current.submit({ operations: [] })).rejects.toBe(failure)
    })
    expect(result.current.error?.operationIndex).toBe(1)
    expect(result.current.phase).toBe("idle")
  })

  it("records a timed out submission as pending", async () => {
    action.mockRejectedValue(createStellarError("TX_TIMEOUT", undefined, { hash: "h" }))
    const { result } = renderHook(() => useSubmitOperations())
    await act(async () => {
      await result.current.submit({ operations: [] }).catch(() => undefined)
    })
    expect(result.current.result).toEqual({ hash: "h", status: "pending" })
  })
})
