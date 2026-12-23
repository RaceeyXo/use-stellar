import { getHorizonServer } from "../utils"
import { createStellarError } from "../errors"
import { assetToSdkAsset } from "./trades"
import type { Asset, NetworkConfig, TradeAggregation, TradeAggregationResolution } from "../types"

/** Every bucket size Horizon's `/trade_aggregations` accepts, in seconds. */
export const SUPPORTED_RESOLUTIONS: readonly TradeAggregationResolution[] = [
  60, 300, 900, 3600, 86400, 604800,
]

/** Records per Horizon request: the most Horizon returns in one page. */
const PAGE_LIMIT = 200

/** The most buckets one range may span. Past this, ask for a larger resolution. */
export const MAX_TRADE_AGGREGATION_BUCKETS = 10_000

/** True when `resolution` is one Horizon accepts. */
export function isSupportedResolution(
  resolution: unknown
): resolution is TradeAggregationResolution {
  return SUPPORTED_RESOLUTIONS.includes(resolution as TradeAggregationResolution)
}

function toMs(moment: Date | string | number): number {
  return new Date(moment).getTime()
}

/**
 * Rounds a time range out to whole buckets: the start down and the end up, so
 * the bucket in progress is included. Any `start` and `end` inside the same
 * buckets give the same range, which is what keeps the cache key stable when a
 * caller passes a fresh `Date` on every render.
 *
 * @returns Milliseconds since the epoch.
 * @throws {StellarError} `VALIDATION_ERROR` for an unsupported resolution, an
 *   invalid date, an end before the start, or a range of more than
 *   {@link MAX_TRADE_AGGREGATION_BUCKETS} buckets.
 */
export function roundTradeAggregationRange(
  start: Date | string | number,
  end: Date | string | number,
  resolution: TradeAggregationResolution
): { start: number; end: number } {
  if (!isSupportedResolution(resolution)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Unsupported resolution ${String(resolution)}. Use one of ${SUPPORTED_RESOLUTIONS.join(", ")} seconds.`
    )
  }
  const startMs = toMs(start)
  const endMs = toMs(end)
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw createStellarError("VALIDATION_ERROR", "start and end must be valid dates.")
  }
  if (endMs < startMs) {
    throw createStellarError("VALIDATION_ERROR", "end must not be before start.")
  }
  const size = resolution * 1000
  const range = {
    start: Math.floor(startMs / size) * size,
    end: Math.max(Math.ceil(endMs / size) * size, Math.floor(startMs / size) * size + size),
  }
  if ((range.end - range.start) / size > MAX_TRADE_AGGREGATION_BUCKETS) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `That range spans more than ${MAX_TRADE_AGGREGATION_BUCKETS} buckets. ` +
        "Use a shorter range or a larger resolution."
    )
  }
  return range
}

export interface TradeAggregationsOptions {
  baseAsset: Asset
  counterAsset: Asset
  resolution: TradeAggregationResolution
  start: Date | string | number
  end: Date | string | number
}

/**
 * Fetches OHLCV buckets for a market from Horizon's `/trade_aggregations`,
 * following every page. Prices and volumes stay strings.
 *
 * Horizon returns no bucket for a period with no trades, so the result can
 * have gaps.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for a bad resolution or range.
 */
export async function fetchTradeAggregations(
  networkConfig: NetworkConfig,
  options: TradeAggregationsOptions
): Promise<TradeAggregation[]> {
  const { resolution } = options
  const range = roundTradeAggregationRange(options.start, options.end, resolution)
  const server = getHorizonServer(networkConfig)

  let page = await server
    .tradeAggregation(
      assetToSdkAsset(options.baseAsset),
      assetToSdkAsset(options.counterAsset),
      range.start,
      range.end,
      resolution * 1000,
      0
    )
    .limit(PAGE_LIMIT)
    .call()

  const buckets: TradeAggregation[] = []
  for (;;) {
    for (const record of page.records) {
      buckets.push({
        timestamp: new Date(Number(record.timestamp)).toISOString(),
        open: record.open,
        high: record.high,
        low: record.low,
        close: record.close,
        average: record.avg,
        baseVolume: record.base_volume,
        counterVolume: record.counter_volume,
        tradeCount: Number(record.trade_count),
      })
    }
    if (page.records.length < PAGE_LIMIT) return buckets
    page = await page.next()
  }
}
