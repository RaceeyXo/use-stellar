/**
 * The store is real, so the refresh after a transfer is the store's genuine
 * invalidation. Only the contract reads and the signed call are mocked.
 */
import { act, renderHook, waitFor } from "@testing-library/react"
import { QueryStore } from "../cache"
import { createStellarError } from "../errors"
import { invokeContract } from "../actions/sorobanWrite"
import { readTokenAllowance, readTokenBalance, readTokenMetadata } from "../queries/token"
import { useToken } from "./useToken"

const CONTRACT_ID = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
const ME = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const OTHER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"

let mockQueryStore = new QueryStore()
let mockWallet: { connected: boolean; address: string | null; wallet: string | null } = {
  connected: true,
  address: ME,
  wallet: "freighter",
}

jest.mock("../context/StellarProvider", () => ({
  useStellarContext: () => ({
    network: "testnet",
    networkConfig: {
      network: "testnet",
      networkPassphrase: "Test SDF Network ; September 2015",
      sorobanUrl: "https://soroban-testnet.stellar.org",
      horizonUrl: "https://horizon-testnet.stellar.org",
    },
    wallet: mockWallet,
    queryStore: mockQueryStore,
  }),
}))
jest.mock("../queries/token", () => ({
  ...jest.requireActual("../queries/token"),
  readTokenMetadata: jest.fn(),
  readTokenBalance: jest.fn(),
  readTokenAllowance: jest.fn(),
}))
jest.mock("../actions/sorobanWrite", () => ({
  ...jest.requireActual("../actions/sorobanWrite"),
  invokeContract: jest.fn(),
}))

const mockMetadata = readTokenMetadata as jest.Mock
const mockBalance = readTokenBalance as jest.Mock
const mockAllowance = readTokenAllowance as jest.Mock
const mockInvoke = invokeContract as jest.Mock

beforeEach(() => {
  mockQueryStore = new QueryStore()
  mockWallet = { connected: true, address: ME, wallet: "freighter" }
  mockMetadata.mockReset().mockResolvedValue({ name: "USD Coin", symbol: "USDC", decimals: 7 })
  mockBalance.mockReset().mockResolvedValue(125000000n)
  mockAllowance.mockReset()
  mockInvoke.mockReset().mockResolvedValue({ hash: "abc123", result: null })
})

describe("useToken", () => {
  it("loads the connected wallet's balance, raw and formatted, and the metadata", async () => {
    const { result } = renderHook(() => useToken({ contractId: CONTRACT_ID }))
    await waitFor(() => expect(result.current.balance).not.toBeNull())

    expect(result.current.balance).toEqual({ raw: 125000000n, formatted: "12.5000000" })
    expect(result.current.metadata).toEqual({ name: "USD Coin", symbol: "USDC", decimals: 7 })
    expect(result.current.error).toBeNull()
    expect(mockBalance).toHaveBeenCalledWith(expect.anything(), {
      contractId: CONTRACT_ID,
      address: ME,
    })
  })

  it("reads another address when one is given", async () => {
    const { result } = renderHook(() => useToken({ contractId: CONTRACT_ID, address: OTHER }))
    await waitFor(() => expect(result.current.balance).not.toBeNull())
    expect(mockBalance).toHaveBeenCalledWith(expect.anything(), {
      contractId: CONTRACT_ID,
      address: OTHER,
    })
  })

  it("loads metadata but no balance when no wallet is connected", async () => {
    mockWallet = { connected: false, address: null, wallet: null }
    const { result } = renderHook(() => useToken({ contractId: CONTRACT_ID }))
    await waitFor(() => expect(result.current.metadata).not.toBeNull())
    expect(result.current.balance).toBeNull()
    expect(mockBalance).not.toHaveBeenCalled()
  })

  it("shares the metadata between components", async () => {
    const first = renderHook(() => useToken({ contractId: CONTRACT_ID }))
    const second = renderHook(() => useToken({ contractId: CONTRACT_ID, address: OTHER }))
    await waitFor(() => expect(first.result.current.metadata).not.toBeNull())
    await waitFor(() => expect(second.result.current.metadata).not.toBeNull())
    expect(mockMetadata).toHaveBeenCalledTimes(1)
  })

  it("reports a contract that is not a token", async () => {
    mockMetadata.mockRejectedValue(
      createStellarError(
        "SIMULATION_FAILED",
        `Contract "${CONTRACT_ID}" does not look like a SEP-41 token`
      )
    )
    const { result } = renderHook(() => useToken({ contractId: CONTRACT_ID }))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error).toMatchObject({
      code: "SIMULATION_FAILED",
      message: expect.stringContaining("SEP-41"),
    })
    expect(result.current.balance).toBeNull()
  })

  it("reports an invalid contract ID without a request", () => {
    const { result } = renderHook(() => useToken({ contractId: "nope" }))
    expect(result.current.error?.code).toBe("VALIDATION_ERROR")
    expect(mockMetadata).not.toHaveBeenCalled()
    expect(mockBalance).not.toHaveBeenCalled()
  })

  it("refreshes the balance after a transfer", async () => {
    const { result } = renderHook(() => useToken({ contractId: CONTRACT_ID }))
    await waitFor(() => expect(result.current.balance?.formatted).toBe("12.5000000"))

    mockBalance.mockResolvedValue(100000000n)
    let outcome: { hash: string } | undefined
    await act(async () => {
      outcome = await result.current.transfer(OTHER, "2.5")
    })

    expect(outcome).toEqual({ hash: "abc123" })
    expect(mockInvoke).toHaveBeenCalledWith(
      expect.objectContaining({ network: "testnet" }),
      expect.objectContaining({ contractId: CONTRACT_ID, method: "transfer" })
    )
    await waitFor(() => expect(result.current.balance?.formatted).toBe("10.0000000"))
  })

  it("rejects an amount with more decimals than the token, without signing", async () => {
    const { result } = renderHook(() => useToken({ contractId: CONTRACT_ID }))
    await waitFor(() => expect(result.current.metadata).not.toBeNull())
    await expect(result.current.transfer(OTHER, "1.123456789")).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
    expect(mockInvoke).not.toHaveBeenCalled()
  })

  it("refuses to transfer before the decimals are known", async () => {
    mockMetadata.mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useToken({ contractId: CONTRACT_ID }))
    await expect(result.current.transfer(OTHER, "1")).rejects.toThrow(/decimals have not loaded/)
  })

  it("approves with an explicit expiry", async () => {
    const { result } = renderHook(() => useToken({ contractId: CONTRACT_ID }))
    await waitFor(() => expect(result.current.metadata).not.toBeNull())
    await act(async () => {
      await result.current.approve(OTHER, "3", { expirationLedger: 99 })
    })
    expect(mockInvoke).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ method: "approve" })
    )
  })

  it("reads an allowance, formatted", async () => {
    mockAllowance.mockResolvedValue(30000000n)
    const { result } = renderHook(() => useToken({ contractId: CONTRACT_ID }))
    await waitFor(() => expect(result.current.metadata).not.toBeNull())
    await expect(result.current.allowance(OTHER)).resolves.toEqual({
      raw: 30000000n,
      formatted: "3.0000000",
    })
    expect(mockAllowance).toHaveBeenCalledWith(expect.anything(), {
      contractId: CONTRACT_ID,
      owner: ME,
      spender: OTHER,
    })
  })
})
