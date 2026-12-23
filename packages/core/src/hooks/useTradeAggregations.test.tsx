/**
 * The store is real, so request sharing and the stable key are the store's
 * genuine behaviour. Only the Horizon request is mocked.
 */
import { renderHook, waitFor } from "@testing-library/react"
import { QueryStore } from "../cache"
import { fetchTradeAggregations } from "../queries/tradeAggregations"
import { useTradeAggregations } from "./useTradeAggregations"
import type { TradeAggregationResolution } from "../types"

let mockQueryStore = new QueryStore()

jest.mock("../context/StellarProvider", () => ({
  useStellarContext: () => ({
    network: "testnet",
    networkConfig: {
      network: "testnet",
      networkPassphrase: "Test SDF Network ; September 2015",
      horizonUrl: "https://horizon-testnet.stellar.org",
    },
    queryStore: mockQueryStore,
  }),
}))
jest.mock("../queries/tradeAggregations", () => ({
  ...jest.requireActual("../queries/tradeAggregations"),
  fetchTradeAggregations: jest.fn(),
}))

const mockFetch = fetchTradeAggregations as jest.Mock

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" }
const HOUR = 3_600_000
const NOW = Date.UTC(2026, 0, 1, 12, 20)
const BUCKET = {
  timestamp: "2026-01-01T11:00:00.000Z",
  open: "0.1",
  high: "0.2",
  low: "0.1",
  close: "0.2",
  average: "0.15",
  baseVolume: "10",
  counterVolume: "1.5",
  tradeCount: 3,
}

beforeEach(() => {
  mockQueryStore = new QueryStore()
  mockFetch.mockReset().mockResolvedValue([BUCKET])
})

describe("useTradeAggregations", () => {
  it("loads the buckets for the rounded range", async () => {
    const { result } = renderHook(() =>
      useTradeAggregations({
        baseAsset: "XLM",
        counterAsset: USDC,
        resolution: 3600,
        start: NOW - 2 * HOUR,
        end: NOW,
      })
    )
    await waitFor(() => expect(result.current.data).toEqual([BUCKET]))
    expect(result.current.error).toBeNull()
    expect(mockFetch).toHaveBeenCalledWith(expect.anything(), {
      baseAsset: "XLM",
      counterAsset: USDC,
      resolution: 3600,
      start: Date.UTC(2026, 0, 1, 10),
      end: Date.UTC(2026, 0, 1, 13),
    })
  })

  it("does not start a new request when a fresh Date is passed on every render", async () => {
    let tick = 0
    const { result, rerender } = renderHook(() =>
      useTradeAggregations({
        baseAsset: "XLM",
        counterAsset: USDC,
        resolution: 3600,
        start: new Date(NOW - 2 * HOUR + tick * 1000),
        end: new Date(NOW + tick * 1000),
      })
    )
    await waitFor(() => expect(result.current.data).not.toBeNull())
    for (tick = 1; tick <= 5; tick++) rerender()
    await waitFor(() => expect(result.current.data).not.toBeNull())
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("shares one request between components showing the same market", async () => {
    const options = {
      baseAsset: "XLM" as const,
      counterAsset: USDC,
      resolution: 900 as const,
      start: NOW - HOUR,
      end: NOW,
    }
    const a = renderHook(() => useTradeAggregations(options))
    const b = renderHook(() => useTradeAggregations({ ...options, start: NOW - HOUR + 1000 }))
    await waitFor(() => expect(a.result.current.data).not.toBeNull())
    await waitFor(() => expect(b.result.current.data).not.toBeNull())
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("gives a VALIDATION_ERROR and no request for an unsupported resolution", () => {
    const { result } = renderHook(() =>
      useTradeAggregations({
        baseAsset: "XLM",
        counterAsset: USDC,
        // @ts-expect-error 120 seconds is not a resolution Horizon supports
        resolution: 120,
        start: NOW - HOUR,
        end: NOW,
      })
    )
    expect(result.current.error?.code).toBe("VALIDATION_ERROR")
    expect(result.current.loading).toBe(false)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("gives a VALIDATION_ERROR for a reversed range", () => {
    const { result } = renderHook(() =>
      useTradeAggregations({
        baseAsset: "XLM",
        counterAsset: USDC,
        resolution: 60 as TradeAggregationResolution,
        start: NOW,
        end: NOW - HOUR,
      })
    )
    expect(result.current.error?.message).toMatch(/end must not be before start/)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("does nothing while disabled", () => {
    const { result } = renderHook(() =>
      useTradeAggregations({
        baseAsset: "XLM",
        counterAsset: USDC,
        resolution: 3600,
        start: NOW - HOUR,
        end: NOW,
        enabled: false,
      })
    )
    expect(result.current.data).toBeNull()
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
