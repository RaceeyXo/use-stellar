import { renderHook, waitFor, act } from "@testing-library/react"
import React from "react"
import { StellarProvider } from "../context/StellarProvider"
import { useTradeAggregations } from "./useTradeAggregations"

jest.mock("../queries/tradeAggregations", () => {
  const actual = jest.requireActual("../queries/tradeAggregations")
  return {
    ...actual,
    fetchTradeAggregations: jest.fn(),
  }
})

import { fetchTradeAggregations } from "../queries/tradeAggregations"

const mockFetchTradeAggregations = fetchTradeAggregations as jest.Mock

const XLM = "XLM" as const
const USDC = { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }

const MOCK_PAGE = {
  records: [
    {
      timestamp: "2024-06-01T12:00:00Z",
      open: "0.2500000",
      high: "0.2600000",
      low: "0.2400000",
      close: "0.2550000",
      volume: "1000.0000000",
    },
  ],
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(StellarProvider, { network: "testnet", children })
}

beforeEach(() => {
  jest.clearAllMocks()
  mockFetchTradeAggregations.mockResolvedValue(MOCK_PAGE)
})

function renderAggregations(options: Partial<{
  baseAsset: Asset
  counterAsset: Asset
  resolution: number
  start: Date | string
  end: Date | string
}> = {}) {
  return renderHook(
    () =>
      useTradeAggregations({
        baseAsset: XLM,
        counterAsset: USDC,
        resolution: 3600,
        start: new Date("2024-06-01T00:00:00Z"),
        end: new Date("2024-06-02T00:00:00Z"),
        ...options,
      }),
    { wrapper }
  )
}

describe("useTradeAggregations — resolutions", () => {
  it("fetches for a supported resolution and keeps prices as strings", async () => {
    const { result } = renderAggregations({ resolution: 3600 })

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(mockFetchTradeAggregations).toHaveBeenCalledTimes(1)
    const [_config, opts] = mockFetchTradeAggregations.mock.calls[0]
    expect(opts.resolution).toBe(3600)
    expect(result.current.data).toHaveLength(1)
    expect(typeof result.current.data![0].close).toBe("string")
    expect(result.current.error).toBeNull()
  })

  it("returns an empty array for an empty period", async () => {
    mockFetchTradeAggregations.mockResolvedValue({ records: [] })

    const { result } = renderAggregations({ resolution: 86400 })

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.data).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it("surfaces a VALIDATION_ERROR for an unsupported resolution without fetching", async () => {
    const { result } = renderAggregations({ resolution: 120 as never })

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error?.code).toBe("VALIDATION_ERROR")
    expect(result.current.data).toBeNull()
    expect(mockFetchTradeAggregations).not.toHaveBeenCalled()
  })
})

describe("useTradeAggregations — cache stability", () => {
  it("does not re-fetch when a new Date is passed on each render", async () => {
    const { result, rerender } = renderAggregations()

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mockFetchTradeAggregations).toHaveBeenCalledTimes(1)

    rerender({
      resolution: 3600,
      start: new Date("2024-06-01T00:00:01Z"),
      end: new Date("2024-06-02T00:00:01Z"),
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mockFetchTradeAggregations).toHaveBeenCalledTimes(1)
  })

  it("re-fetches when the resolution changes", async () => {
    const { result, rerender } = renderAggregations({ resolution: 3600 })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mockFetchTradeAggregations).toHaveBeenCalledTimes(1)

    rerender({ resolution: 86400 })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mockFetchTradeAggregations).toHaveBeenCalledTimes(2)
  })

  it("refetch re-runs the request", async () => {
    const { result } = renderAggregations()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mockFetchTradeAggregations).toHaveBeenCalledTimes(1)

    await act(async () => {
      result.current.refetch()
    })

    await waitFor(() => expect(mockFetchTradeAggregations).toHaveBeenCalledTimes(2))
  })
})
