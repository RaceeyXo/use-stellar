import { getHorizonServer } from "../utils"
import {
  fetchTradeAggregations,
  MAX_TRADE_AGGREGATION_BUCKETS,
  roundTradeAggregationRange,
  SUPPORTED_RESOLUTIONS,
} from "./tradeAggregations"
import type { NetworkConfig, TradeAggregationResolution } from "../types"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
}))

const mockGetHorizonServer = getHorizonServer as jest.Mock

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" }
const NETWORK = {
  network: "testnet",
  networkPassphrase: "Test SDF Network ; September 2015",
  horizonUrl: "https://horizon-testnet.stellar.org",
} as NetworkConfig
const HOUR = 3_600_000
const T0 = Date.UTC(2026, 0, 1)

function record(timestamp: number, i = 0) {
  return {
    timestamp: String(timestamp),
    trade_count: String(i + 1),
    base_volume: `${i}.0000000`,
    counter_volume: `${i * 2}.0000000`,
    avg: "0.1000000",
    open: "0.1000000",
    high: "0.1200000",
    low: "0.0900000",
    close: "0.1100000",
  }
}

/** A Horizon builder whose pages are the given record lists, in order. */
function horizonWithPages(pages: ReturnType<typeof record>[][]) {
  const pageAt = (n: number): { records: unknown[]; next: jest.Mock } => ({
    records: pages[n] ?? [],
    next: jest.fn(async () => pageAt(n + 1)),
  })
  const builder = { limit: jest.fn(), call: jest.fn(async () => pageAt(0)) }
  builder.limit.mockReturnValue(builder)
  const server = { tradeAggregation: jest.fn((..._args: unknown[]) => builder) }
  mockGetHorizonServer.mockReturnValue(server)
  return { server, builder }
}

beforeEach(() => mockGetHorizonServer.mockReset())

describe("roundTradeAggregationRange", () => {
  it("rounds the start down and the end up to whole buckets", () => {
    expect(roundTradeAggregationRange(T0 + 10 * 60_000, T0 + 2 * HOUR + 1, 3600)).toEqual({
      start: T0,
      end: T0 + 3 * HOUR,
    })
  })

  it("gives the same range for any moment inside the same buckets", () => {
    const a = roundTradeAggregationRange(new Date(T0 + 1000), new Date(T0 + HOUR + 5000), 3600)
    const b = roundTradeAggregationRange(new Date(T0 + 50_000), new Date(T0 + HOUR + 90_000), 3600)
    expect(a).toEqual(b)
  })

  it("covers at least one bucket when start and end are equal", () => {
    expect(roundTradeAggregationRange(T0, T0, 60)).toEqual({ start: T0, end: T0 + 60_000 })
  })

  it("accepts ISO strings", () => {
    expect(roundTradeAggregationRange("2026-01-01T00:30:00Z", "2026-01-01T00:30:00Z", 900)).toEqual(
      {
        start: T0 + 30 * 60_000,
        end: T0 + 45 * 60_000,
      }
    )
  })

  it.each(SUPPORTED_RESOLUTIONS)("accepts a resolution of %p seconds", resolution => {
    expect(() => roundTradeAggregationRange(T0, T0 + 1, resolution)).not.toThrow()
  })

  it.each([0, 30, 120, 7200, "3600"])("rejects a resolution of %p", resolution => {
    expect(() =>
      roundTradeAggregationRange(T0, T0 + HOUR, resolution as unknown as TradeAggregationResolution)
    ).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }))
  })

  it("rejects invalid dates, a reversed range and too many buckets", () => {
    const bad = expect.objectContaining({ code: "VALIDATION_ERROR" })
    expect(() => roundTradeAggregationRange("not a date", T0, 60)).toThrow(bad)
    expect(() => roundTradeAggregationRange(T0 + HOUR, T0, 60)).toThrow(bad)
    expect(() =>
      roundTradeAggregationRange(T0, T0 + (MAX_TRADE_AGGREGATION_BUCKETS + 1) * 60_000, 60)
    ).toThrow(/more than 10000 buckets/)
    expect(() =>
      roundTradeAggregationRange(T0, T0 + MAX_TRADE_AGGREGATION_BUCKETS * 60_000, 60)
    ).not.toThrow()
  })
})

describe("fetchTradeAggregations", () => {
  it("asks Horizon for the rounded range in milliseconds and keeps prices as strings", async () => {
    const { server, builder } = horizonWithPages([[record(T0), record(T0 + HOUR, 1)]])
    const buckets = await fetchTradeAggregations(NETWORK, {
      baseAsset: "XLM",
      counterAsset: USDC,
      resolution: 3600,
      start: T0 + 5,
      end: T0 + HOUR + 5,
    })

    const [base, counter, start, end, resolution, offset] = server.tradeAggregation.mock
      .calls[0] as [{ isNative(): boolean }, { getCode(): string }, ...number[]]
    expect(base.isNative()).toBe(true)
    expect(counter.getCode()).toBe("USDC")
    expect([start, end, resolution, offset]).toEqual([T0, T0 + 2 * HOUR, HOUR, 0])
    expect(builder.limit).toHaveBeenCalledWith(200)
    expect(buckets).toEqual([
      {
        timestamp: "2026-01-01T00:00:00.000Z",
        open: "0.1000000",
        high: "0.1200000",
        low: "0.0900000",
        close: "0.1100000",
        average: "0.1000000",
        baseVolume: "0.0000000",
        counterVolume: "0.0000000",
        tradeCount: 1,
      },
      expect.objectContaining({ timestamp: "2026-01-01T01:00:00.000Z", tradeCount: 2 }),
    ])
  })

  it("follows every page", async () => {
    const full = Array.from({ length: 200 }, (_, i) => record(T0 + i * 60_000, i))
    horizonWithPages([full, [record(T0 + 200 * 60_000)]])
    const buckets = await fetchTradeAggregations(NETWORK, {
      baseAsset: "XLM",
      counterAsset: USDC,
      resolution: 60,
      start: T0,
      end: T0 + 300 * 60_000,
    })
    expect(buckets).toHaveLength(201)
  })

  it("returns an empty list when nothing traded", async () => {
    horizonWithPages([[]])
    await expect(
      fetchTradeAggregations(NETWORK, {
        baseAsset: "XLM",
        counterAsset: USDC,
        resolution: 86400,
        start: T0,
        end: T0,
      })
    ).resolves.toEqual([])
  })

  it("rejects an unsupported resolution without a request", async () => {
    horizonWithPages([[]])
    await expect(
      fetchTradeAggregations(NETWORK, {
        baseAsset: "XLM",
        counterAsset: USDC,
        resolution: 120 as TradeAggregationResolution,
        start: T0,
        end: T0 + HOUR,
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(mockGetHorizonServer).not.toHaveBeenCalled()
  })
})
