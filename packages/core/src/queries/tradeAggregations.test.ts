/**
 * Tests for the framework-neutral trade-aggregations query in {@link ./tradeAggregations}.
 *
 * The whole SDK is mocked so no real network call is made, mirroring
 * `queries/soroban.test.ts`.
 */

const mockTradeAggregationsCall = jest.fn()
let mockTradeAggregationsResult: { records: unknown[] } = { records: [] }

jest.mock("@stellar/stellar-sdk", () => {
  class MockAsset {
    constructor(public readonly code: string, public readonly issuer: string) {}
    static native() {
      return new MockAsset("native", "")
    }
  }

  return {
    Asset: MockAsset,
    Horizon: {
      Server: jest.fn().mockImplementation(() => ({
        tradeAggregations: () => ({
          call: mockTradeAggregationsCall,
        }),
      })),
      ServerApi: {},
    },
  }
})

import {
  fetchTradeAggregations,
  isSupportedResolution,
  roundToResolution,
  SUPPORTED_RESOLUTIONS,
} from "./tradeAggregations"
import type { NetworkConfig } from "../types"

const networkConfig: NetworkConfig = {
  network: "testnet",
  horizonUrl: "https://horizon-testnet.stellar.org",
  sorobanUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
}

const XLM = "XLM" as const
const USDC = { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }

beforeEach(() => {
  jest.clearAllMocks()
  mockTradeAggregationsResult = { records: [] }
  mockTradeAggregationsCall.mockResolvedValue(mockTradeAggregationsResult)
})

describe("isSupportedResolution", () => {
  it("accepts each resolution Horizon supports", () => {
    for (const resolution of SUPPORTED_RESOLUTIONS) {
      expect(isSupportedResolution(resolution)).toBe(true)
    }
  })

  it("rejects unsupported resolutions", () => {
    expect(isSupportedResolution(1)).toBe(false)
    expect(isSupportedResolution(120)).toBe(false)
    expect(isSupportedResolution("3600")).toBe(false)
  })
})

describe("roundToResolution", () => {
  it("rounds down to the resolution boundary", () => {
    const d = roundToResolution("2024-06-01T12:07:30.000Z", 3600)
    expect(d.toISOString()).toBe("2024-06-01T12:00:00.000Z")
  })

  it("keeps already-aligned moments unchanged", () => {
    const d = roundToResolution("2024-06-01T12:00:00.000Z", 3600)
    expect(d.toISOString()).toBe("2024-06-01T12:00:00.000Z")
  })

  it("rounds to 1 minute for resolution 60", () => {
    const d = roundToResolution("2024-06-01T12:07:30.999Z", 60)
    expect(d.toISOString()).toBe("2024-06-01T12:07:00.000Z")
  })
})

describe("fetchTradeAggregations", () => {
  it("returns each bucket as a TradeAggregation with prices kept as strings", async () => {
    mockTradeAggregationsResult = {
      records: [
        {
          timestamp: "2024-06-01T12:00:00Z",
          open: "0.2500000",
          high: "0.2600000",
          low: "0.2400000",
          close: "0.2550000",
          volume: "1000.0000000",
        },
        {
          timestamp: "2024-06-01T13:00:00Z",
          open: "0.2550000",
          high: "0.2700000",
          low: "0.2500000",
          close: "0.2650000",
          volume: "1200.5000000",
        },
      ],
    }

    const data = await fetchTradeAggregations(networkConfig, {
      baseAsset: XLM,
      counterAsset: USDC,
      resolution: 3600,
      start: new Date("2024-06-01T12:00:00Z"),
      end: new Date("2024-06-01T14:00:00Z"),
    })

    expect(data).toHaveLength(2)
    expect(data[0]).toEqual({
      timestamp: "2024-06-01T12:00:00Z",
      open: "0.2500000",
      high: "0.2600000",
      low: "0.2400000",
      close: "0.2550000",
      volume: "1000.0000000",
    })
    expect(typeof data[0].close).toBe("string")
  })

  it("rounds the time range to the resolution before requesting", async () => {
    await fetchTradeAggregations(networkConfig, {
      baseAsset: XLM,
      counterAsset: USDC,
      resolution: 3600,
      start: new Date("2024-06-01T12:07:30Z"),
      end: new Date("2024-06-01T13:59:59Z"),
    })

    const [_base, _counter, options] = mockTradeAggregationsCall.mock.calls[0]
    expect(options.startTime).toBe("2024-06-01T12:00:00.000Z")
    expect(options.endTime).toBe("2024-06-01T13:00:00.000Z")
    expect(options.resolution).toBe("3600")
  })

  it("uses each supported resolution", async () => {
    for (const resolution of SUPPORTED_RESOLUTIONS) {
      await fetchTradeAggregations(networkConfig, {
        baseAsset: XLM,
        counterAsset: USDC,
        resolution,
        start: new Date("2024-06-01T00:00:00Z"),
        end: new Date("2024-06-02T00:00:00Z"),
      })
      expect(mockTradeAggregationsCall).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ resolution: String(resolution) })
      )
    }
  })

  it("throws VALIDATION_ERROR for an unsupported resolution", async () => {
    await expect(
      fetchTradeAggregations(networkConfig, {
        baseAsset: XLM,
        counterAsset: USDC,
        resolution: 120 as unknown as never,
        start: new Date("2024-06-01T00:00:00Z"),
        end: new Date("2024-06-02T00:00:00Z"),
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })
})
