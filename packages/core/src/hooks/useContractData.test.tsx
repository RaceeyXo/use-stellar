/**
 * Tests for useContractData. The store is real, so request sharing between
 * components is the store's genuine behaviour; only the RPC server is mocked.
 */
import { renderHook, render, waitFor } from "@testing-library/react"
import { rpc, xdr, nativeToScVal } from "@stellar/stellar-sdk"
import { QueryStore } from "../cache"
import { useContractData } from "./useContractData"

// The testnet native-asset (XLM) contract.
const CONTRACT_ID = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"

let mockQueryStore = new QueryStore()

jest.mock("../context/StellarProvider", () => ({
  useStellarContext: () => ({
    networkConfig: {
      network: "testnet",
      networkPassphrase: "Test SDF Network ; September 2015",
      sorobanUrl: "https://soroban-testnet.stellar.org",
      horizonUrl: "https://horizon-testnet.stellar.org",
    },
    wallet: { address: null },
    queryStore: mockQueryStore,
  }),
}))

const mockGetLedgerEntries = jest.fn()

function entriesWith(value: xdr.ScVal, liveUntilLedgerSeq: number) {
  return {
    latestLedger: 1000,
    entries: [
      {
        key: {} as xdr.LedgerKey,
        lastModifiedLedgerSeq: 900,
        liveUntilLedgerSeq,
        val: { type: "contractData", contractData: { val: value } },
      },
    ],
  }
}

beforeEach(() => {
  mockQueryStore = new QueryStore()
  mockGetLedgerEntries.mockReset()
  ;(rpc.Server as unknown as jest.Mock).mockImplementation(() => ({
    getLedgerEntries: mockGetLedgerEntries,
  }))
})

describe("useContractData", () => {
  it("returns a persistent entry's value and liveUntilLedger", async () => {
    mockGetLedgerEntries.mockResolvedValue(entriesWith(nativeToScVal(7, { type: "u32" }), 5000))

    const { result } = renderHook(() =>
      useContractData<number>({
        contractId: CONTRACT_ID,
        key: xdr.ScVal.scvSymbol("COUNTER"),
      })
    )

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBeNull()
    expect(result.current.data).toEqual({
      value: 7,
      liveUntilLedger: 5000,
      lastModifiedLedger: 900,
    })
  })

  it("reads a temporary entry", async () => {
    mockGetLedgerEntries.mockResolvedValue(entriesWith(xdr.ScVal.scvBool(true), 1100))

    const { result } = renderHook(() =>
      useContractData<boolean>({
        contractId: CONTRACT_ID,
        key: xdr.ScVal.scvSymbol("NONCE"),
        durability: "temporary",
      })
    )

    await waitFor(() => expect(result.current.data?.value).toBe(true))
    const [ledgerKey] = mockGetLedgerEntries.mock.calls[0] as [xdr.LedgerKey]
    if (ledgerKey.type !== "contractData") throw new Error(ledgerKey.type)
    expect(ledgerKey.contractData.durability.name).toBe("temporary")
  })

  it("gives data: null and no error for a missing entry", async () => {
    mockGetLedgerEntries.mockResolvedValue({ latestLedger: 1000, entries: [] })

    const { result } = renderHook(() =>
      useContractData({ contractId: CONTRACT_ID, key: xdr.ScVal.scvSymbol("MISSING") })
    )

    await waitFor(() => expect(mockGetLedgerEntries).toHaveBeenCalled())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it("gives VALIDATION_ERROR for an invalid contract ID", async () => {
    const { result } = renderHook(() =>
      useContractData({ contractId: "CBAD", key: xdr.ScVal.scvSymbol("COUNTER") })
    )

    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error?.code).toBe("VALIDATION_ERROR")
    expect(result.current.data).toBeNull()
    expect(mockGetLedgerEntries).not.toHaveBeenCalled()
  })

  it("does not fetch without a contract ID", () => {
    const { result } = renderHook(() =>
      useContractData({ contractId: "", key: xdr.ScVal.scvSymbol("COUNTER") })
    )

    expect(result.current.loading).toBe(false)
    expect(mockGetLedgerEntries).not.toHaveBeenCalled()
  })

  it("makes one request for two components reading the same entry", async () => {
    mockGetLedgerEntries.mockResolvedValue(entriesWith(nativeToScVal(3, { type: "u32" }), 5000))
    const seen: (number | undefined)[][] = [[], []]

    function Reader({ index }: { index: number }) {
      // Each component builds its own ScVal; equal XDR must share one entry.
      const { data } = useContractData<number>({
        contractId: CONTRACT_ID,
        key: xdr.ScVal.scvSymbol("COUNTER"),
      })
      seen[index]!.push(data?.value)
      return null
    }

    render(
      <>
        <Reader index={0} />
        <Reader index={1} />
      </>
    )

    await waitFor(() => {
      expect(seen[0]).toContain(3)
      expect(seen[1]).toContain(3)
    })
    expect(mockGetLedgerEntries).toHaveBeenCalledTimes(1)
  })

  it("keeps persistent and temporary entries with the same key apart", async () => {
    mockGetLedgerEntries
      .mockResolvedValueOnce(entriesWith(nativeToScVal(1, { type: "u32" }), 5000))
      .mockResolvedValueOnce(entriesWith(nativeToScVal(2, { type: "u32" }), 1100))

    const key = xdr.ScVal.scvSymbol("COUNTER")
    const { result: persistent } = renderHook(() =>
      useContractData<number>({ contractId: CONTRACT_ID, key })
    )
    await waitFor(() => expect(persistent.current.data?.value).toBe(1))

    const { result: temporary } = renderHook(() =>
      useContractData<number>({ contractId: CONTRACT_ID, key, durability: "temporary" })
    )
    await waitFor(() => expect(temporary.current.data?.value).toBe(2))
    expect(mockGetLedgerEntries).toHaveBeenCalledTimes(2)
  })
})
