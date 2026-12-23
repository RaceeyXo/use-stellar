import { renderHook, act } from "@testing-library/react"
import { useAccountMerge } from "./useAccountMerge"
import { useStellarContext } from "../context/StellarProvider"
import { accountMerge } from "../actions/accountMerge"
import { createStellarError } from "../errors"
import { isBrowser } from "../utils"

jest.mock("../context/StellarProvider")
jest.mock("../actions/accountMerge")
jest.mock("../utils", () => ({ ...jest.requireActual("../utils"), isBrowser: jest.fn() }))

// Testnet addresses only.
const SOURCE = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const DESTINATION = "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO"
const action = accountMerge as jest.Mock
const setWallet = jest.fn()

const context = {
  network: "testnet",
  networkConfig: { network: "testnet", horizonUrl: "https://horizon-testnet.stellar.org" },
  wallet: { connected: true, address: SOURCE, wallet: "freighter", walletNetwork: "testnet" },
  setWallet,
  queryStore: { invalidate: jest.fn() },
  transactionTimeout: 30,
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(isBrowser as jest.Mock).mockReturnValue(true)
  ;(useStellarContext as jest.Mock).mockReturnValue(context)
})

it("reports the closed account and keeps the wallet connected", async () => {
  const outcome = { hash: "h", status: "success", ledger: 1, closedAccount: SOURCE }
  action.mockResolvedValue(outcome)
  const { result } = renderHook(() => useAccountMerge())

  await act(async () => {
    await expect(result.current.merge({ destination: DESTINATION })).resolves.toEqual(outcome)
  })
  expect(action).toHaveBeenCalledWith(
    expect.objectContaining({ network: "testnet", wallet: context.wallet, transactionTimeout: 30 }),
    { destination: DESTINATION }
  )
  expect(result.current.closedAccount).toBe(SOURCE)
  expect(result.current.result).toEqual(outcome)
  expect(setWallet).not.toHaveBeenCalled()
})

it("stores a blocker error and leaves closedAccount empty", async () => {
  action.mockRejectedValue(
    createStellarError("VALIDATION_ERROR", "This account cannot be merged yet.", {
      raw: { blockers: [{ kind: "offers", count: 1 }] },
    })
  )
  const { result } = renderHook(() => useAccountMerge())
  await act(async () => {
    await expect(result.current.merge({ destination: DESTINATION })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
  })
  expect(result.current.error?.raw).toEqual({ blockers: [{ kind: "offers", count: 1 }] })
  expect(result.current.closedAccount).toBeNull()
})

it("records a pending result with the hash on TX_TIMEOUT", async () => {
  action.mockRejectedValue(createStellarError("TX_TIMEOUT", "Timed out", { hash: "abc" }))
  const { result } = renderHook(() => useAccountMerge())
  await act(async () => {
    await result.current.merge({ destination: DESTINATION }).catch(() => undefined)
  })
  expect(result.current.result).toEqual({ hash: "abc", status: "pending" })
  expect(result.current.closedAccount).toBeNull()
})

it("reset clears the closed account", async () => {
  action.mockResolvedValue({ hash: "h", status: "success", ledger: 1, closedAccount: SOURCE })
  const { result } = renderHook(() => useAccountMerge())
  await act(async () => {
    await result.current.merge({ destination: DESTINATION })
  })
  act(() => result.current.reset())
  expect(result.current.closedAccount).toBeNull()
  expect(result.current.result).toBeNull()
})

// #735: the hook used to reject with "SSR not supported" whenever isBrowser()
// was false, which is also true on React Native. The platform check now lives
// in the action (canSignTransactions), so the hook must not gate on isBrowser.
it("reaches the action where isBrowser() is false (React Native)", async () => {
  ;(isBrowser as jest.Mock).mockReturnValue(false)
  action.mockResolvedValue({ hash: "h", ledger: 1, successful: true })
  const { result } = renderHook(() => useAccountMerge())
  await act(async () => {
    await result.current.merge({ destination: DESTINATION })
  })
  expect(action).toHaveBeenCalledTimes(1)
})

it("stores the action's server-rendering refusal on error", async () => {
  const refusal = Object.assign(new Error("only available in the browser or React Native"), {
    code: "VALIDATION_ERROR",
  })
  action.mockRejectedValue(refusal)
  const { result } = renderHook(() => useAccountMerge())
  await act(async () => {
    await expect(result.current.merge({ destination: DESTINATION })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
  })
  expect(result.current.error).toMatchObject({ code: "VALIDATION_ERROR" })
})
