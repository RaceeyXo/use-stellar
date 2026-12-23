import { renderHook, waitFor } from "@testing-library/react"
import React from "react"
import { StellarProvider } from "../context/StellarProvider"
import { useToken } from "./useToken"

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockUseQuery = jest.fn()
const mockQueryStore = { invalidate: jest.fn() }

jest.mock("../cache", () => ({
  useQuery: mockUseQuery,
  QueryStore: class {},
}))

const mockReadTokenBalance = jest.fn()
const mockReadTokenMetadata = jest.fn()
const mockFormatBalance = jest.fn((raw: bigint, decimals: number) => `${raw / 10n ** BigInt(decimals)}`)
const mockParseBalance = jest.fn((amount: string) => BigInt(amount.replace(".", "")))
const mockTokenTransfer = jest.fn()
const mockTokenApprove = jest.fn()

jest.mock("../queries/token", () => ({
  readTokenBalance: mockReadTokenBalance,
  readTokenMetadata: mockReadTokenMetadata,
  formatBalance: mockFormatBalance,
  parseBalance: mockParseBalance,
  tokenBalanceKey: jest.fn(() => ["token", "balance", "mock"]),
  tokenMetadataKey: jest.fn(() => ["token", "metadata", "mock"]),
  TOKEN_METADATA_STALE_TIME: 600_000,
}))

jest.mock("../actions/tokenTransfer", () => ({
  transfer: mockTokenTransfer,
  approve: mockTokenApprove,
}))

// ── Fixtures ──────────────────────────────────────────────────────────────────

const CONTRACT_ID = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM"
const TEST_ADDRESS = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

const MOCK_BALANCE = BigInt("1234567")
const MOCK_METADATA = { name: "USD Coin", symbol: "USDC", decimals: 7 }

function Wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(StellarProvider, { network: "testnet", children })
}

let useQueryCall = 0

function balanceResult(overrides: Partial<{ data: bigint; loading: boolean; error: unknown }> = {}) {
  return {
    data: overrides.data ?? MOCK_BALANCE,
    loading: overrides.loading ?? false,
    error: overrides.error ?? null,
    refetch: jest.fn(),
  }
}

function metadataResult(overrides: Partial<{ data: { name: string; symbol: string; decimals: number }; loading: boolean; error: unknown }> = {}) {
  return {
    data: overrides.data ?? MOCK_METADATA,
    loading: overrides.loading ?? false,
    error: overrides.error ?? null,
    refetch: jest.fn(),
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  useQueryCall = 0
  mockUseQuery.mockImplementation(() => {
    useQueryCall += 1
    return useQueryCall === 1 ? balanceResult() : metadataResult()
  })
  mockReadTokenBalance.mockResolvedValue(MOCK_BALANCE)
  mockReadTokenMetadata.mockResolvedValue(MOCK_METADATA)
  mockTokenTransfer.mockResolvedValue({ hash: "abc123" })
  mockTokenApprove.mockResolvedValue({ hash: "def456" })
})

describe("useToken", () => {
  it("loads balance and metadata and formats the balance", async () => {
    const { result } = renderHook(
      () => useToken({ contractId: CONTRACT_ID, address: TEST_ADDRESS }),
      { wrapper }
    )

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.balance).toEqual({ raw: MOCK_BALANCE, formatted: expect.any(String) })
    expect(result.current.metadata).toEqual(MOCK_METADATA)
    expect(result.current.error).toBeNull()
    expect(mockReadTokenBalance).toHaveBeenCalledTimes(1)
    expect(mockReadTokenMetadata).toHaveBeenCalledTimes(1)
  })

  it("defaults the balance address to the connected wallet", async () => {
    renderHook(() => useToken({ contractId: CONTRACT_ID }), { wrapper })

    await waitFor(() => mockReadTokenBalance.mock.calls.length >= 1)

    const call = mockReadTokenBalance.mock.calls[0][0]
    expect(call.address).toBeDefined()
  })

  it("does not fetch when there is no contract id", () => {
    renderHook(() => useToken({ contractId: "" }), { wrapper })

    expect(mockReadTokenBalance).not.toHaveBeenCalled()
    expect(mockReadTokenMetadata).not.toHaveBeenCalled()
  })

  it("surfaces metadata errors", async () => {
    mockUseQuery.mockImplementation(() => {
      useQueryCall += 1
      return useQueryCall === 1 ? balanceResult() : { ...metadataResult(), error: new Error("boom") }
    })

    const { result } = renderHook(
      () => useToken({ contractId: CONTRACT_ID, address: TEST_ADDRESS }),
      { wrapper }
    )

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error?.message).toBe("boom")
  })

  it("transfer converts the amount and calls the action", async () => {
    const { result } = renderHook(
      () => useToken({ contractId: CONTRACT_ID, address: TEST_ADDRESS }),
      { wrapper }
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.transfer("GCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZ", "10.5")
    })

    expect(mockTokenTransfer).toHaveBeenCalledTimes(1)
    const [runtime, options] = mockTokenTransfer.mock.calls[0]
    expect(options.contractId).toBe(CONTRACT_ID)
    expect(options.from).toBe(TEST_ADDRESS)
    expect(mockParseBalance).toHaveBeenCalledWith("10.5", MOCK_METADATA.decimals)
    expect(mockQueryStore.invalidate).toHaveBeenCalled()
  })

  it("approve converts the amount and calls the action", async () => {
    const { result } = renderHook(
      () => useToken({ contractId: CONTRACT_ID, address: TEST_ADDRESS }),
      { wrapper }
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.approve("GCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZ", "5")
    })

    expect(mockTokenApprove).toHaveBeenCalledTimes(1)
    const [runtime, options] = mockTokenApprove.mock.calls[0]
    expect(options.contractId).toBe(CONTRACT_ID)
    expect(options.from).toBe(TEST_ADDRESS)
    expect(options.spender).toBeDefined()
  })

  it("refetch re-runs both queries", async () => {
    const refetchBalance = jest.fn()
    const refetchMetadata = jest.fn()
    mockUseQuery.mockImplementation(() => {
      useQueryCall += 1
      return useQueryCall === 1
        ? { ...balanceResult(), refetch: refetchBalance }
        : { ...metadataResult(), refetch: refetchMetadata }
    })

    const { result } = renderHook(
      () => useToken({ contractId: CONTRACT_ID, address: TEST_ADDRESS }),
      { wrapper }
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.refetch()
    })

    expect(refetchBalance).toHaveBeenCalledTimes(1)
    expect(refetchMetadata).toHaveBeenCalledTimes(1)
  })
})
