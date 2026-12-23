import { Horizon } from "@stellar/stellar-sdk"
import { getHorizonServer } from "../utils"
import { createStellarError } from "../errors"
import { assetToSdkAsset } from "./trades"
import type { NetworkConfig, TradeAggregation, TradeAggregationResolution } from "../types"

/** Every trade-aggregation resolution Horizon supports, in seconds. */
export const SUPPORTED_RESOLUTIONS: TradeAggregationResolution[] = [
  60, // 1 minute
  300, // 5 minutes
  900, // 15 minutes
  3600, // 1 hour
  86400, // 1 day
  604800, // 1 week
] as const

/** True when `resolution` is one Horizon accepts as a trade-aggregation bucket. */
export function isSupportedResolution(resolution: unknown): resolution is TradeAggregationResolution {
  return typeof resolution === "number" && SUPPORTED_RESOLUTIONS.includes(
    resolution as TradeAggregationResolution
  )
}

/**
 * Rounds a moment down to the nearest resolution boundary.
 *
 * Rounding both ends of a range to the same boundary keeps the cache key
 * stable across renders even when a caller passes a fresh `Date` each time.
 */
export function roundToResolution(
  moment: Date | string,
  resolution: TradeAggregationResolution
): Date {
  const ms = new Date(moment).getTime()
  const resolutionMs = resolution * 1000
  return new Date(Math.floor(ms / resolutionMs) * resolutionMs)
}

export interface TradeAggregationsOptions {
  baseAsset: Asset
  counterAsset: Asset
  resolution: TradeAggregationResolution
  start: Date | string
  end: Date | string
}

/**
 * Fetches trade aggregations from Horizon's `/trade_aggregations` endpoint.
 *
 * Prices and volume are returned as strings — no floating point. The time
 * range is rounded to the resolution before the request so the cache key is
 * stable.
 *
 * @throws {StellarError} `VALIDATION_ERROR` when `resolution` is not supported.
 */
export async function fetchTradeAggregations(
  networkConfig: Pick<NetworkConfig, "horizonUrl">,
  options: TradeAggregationsOptions
): Promise<TradeAggregation[]> {
  const { baseAsset, counterAsset, resolution, start, end } = options

  if (!isSupportedResolution(resolution)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Unsupported resolution "${resolution}". Supported resolutions are ${SUPPORTED_RESOLUTIONS.join(
        ", "
      )} seconds.`
    )
  }

  const roundedStart = roundToResolution(start, resolution)
  const roundedEnd = roundToResolution(end, resolution)

  const server = getHorizonServer(networkConfig)
  const base = assetToSdkAsset(baseAsset)
  const counter = assetToSdkAsset(counterAsset)

  const page = await server
    .tradeAggregations(base, counter, {
      startTime: roundedStart.toISOString(),
      endTime: roundedEnd.toISOString(),
      resolution: String(resolution),
    })
    .call()

  return page.records.map((record: Horizon.ServerApi.TradeAggregationRecord) => ({
    timestamp: record.timestamp,
    open: record.open,
    high: record.high,
    low: record.low,
    close: record.close,
    volume: record.volume,
  }))
}
