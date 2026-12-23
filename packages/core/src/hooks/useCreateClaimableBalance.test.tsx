import { renderHook, act } from "@testing-library/react"
import { useCreateClaimableBalance } from "./useCreateClaimableBalance"
import { useStellarContext } from "../context/StellarProvider"
import { createClaimableBalance } from "../actions/createClaimableBalance"
import { createStellarError } from "../errors"
import { isBrowser } from "../utils"

jest.mock("../context/StellarProvider")
jest.mock("../actions/createClaimableBalance")
jest.mock("../utils", () => ({ ...jest.requireActual("../utils"), isBrowser: jest.fn() }))

// Testnet addresses only.
const SOURCE = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const CLAIMANT = "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO"
const action = createClaimableBalance as jest.Mock

const options = { asset: "XLM" as const, amount: "5", claimants: [{ destination: CLAIMANT }] }
const context = {
  network: "testnet",
  networkConfig: { network: "testnet", horizonUrl: "https://horizon-testnet.stellar.org" },
  wallet: { connected: true, address: SOURCE, wallet: "freighter", walletNetwork: "testnet" },
  queryStore: { invalidate: jest.fn() },
  transactionTimeout: 45,
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(isBrowser as jest.Mock).mockReturnValue(true)
  ;(useStellarContext as jest.Mock).mockReturnValue(context)
})

it("passes the runtime to the action and stores the result", async () => {
  const outcome = {
    hash: "h",
    status: "success",
    ledger: 1,
    balanceId: "00000000" + "a".repeat(64),
  }
  action.mockResolvedValue(outcome)
  const { result } = renderHook(() => useCreateClaimableBalance())

  await act(async () => {
    await expect(result.current.createClaimableBalance(options)).resolves.toEqual(outcome)
  })
  expect(action).toHaveBeenCalledWith(
    expect.objectContaining({ network: "testnet", transactionTimeout: 45, wallet: context.wallet }),
    options
  )
  expect(result.current.result).toEqual(outcome)
  expect(result.current.error).toBeNull()
  expect(result.current.loading).toBe(false)
  expect(result.current.phase).toBe("idle")
})

it("stores a typed error and rethrows it", async () => {
  action.mockRejectedValue(createStellarError("VALIDATION_ERROR", "Add at least one claimant."))
  const { result } = renderHook(() => useCreateClaimableBalance())
  await act(async () => {
    await expect(
      result.current.createClaimableBalance({ ...options, claimants: [] })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })
  expect(result.current.error?.code).toBe("VALIDATION_ERROR")
  expect(result.current.result).toBeNull()
})

it("records a pending result with the hash on TX_TIMEOUT", async () => {
  action.mockRejectedValue(createStellarError("TX_TIMEOUT", "Timed out", { hash: "abc" }))
  const { result } = renderHook(() => useCreateClaimableBalance())
  await act(async () => {
    await result.current.createClaimableBalance(options).catch(() => undefined)
  })
  expect(result.current.result).toEqual({ hash: "abc", status: "pending" })
})

it("reset clears the state", async () => {
  action.mockRejectedValue(createStellarError("NETWORK_ERROR", "offline"))
  const { result } = renderHook(() => useCreateClaimableBalance())
  await act(async () => {
    await result.current.createClaimableBalance(options).catch(() => undefined)
  })
  act(() => result.current.reset())
  expect(result.current.error).toBeNull()
  expect(result.current.result).toBeNull()
})

it("refuses to run on the server", async () => {
  ;(isBrowser as jest.Mock).mockReturnValue(false)
  const { result } = renderHook(() => useCreateClaimableBalance())
  await expect(result.current.createClaimableBalance(options)).rejects.toThrow("SSR")
  expect(action).not.toHaveBeenCalled()
})
