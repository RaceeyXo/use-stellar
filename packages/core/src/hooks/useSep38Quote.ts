import { useEffect, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { useQuery } from "../cache"
import { toStellarError } from "../errors"
import { useAnchor } from "./useAnchor"
import {
  anchorQuoteKey,
  fetchSep38Quote,
  sep10Subject,
  validateSep38Request,
} from "../queries/anchorQuotes"
import type { Sep38Quote, UseSep38QuoteOptions, UseSep38QuoteReturn } from "../types"

/** `setTimeout` fires at once for delays above 2^31 - 1 ms (about 24.8 days). */
const MAX_TIMEOUT = 2_147_483_647

/**
 * Gets an exchange rate from an anchor's SEP-38 quote server, e.g. how much
 * USDC a user receives for 100 USD.
 *
 * - `type: "indicative"` (the default) is an estimate.
 * - `type: "firm"` is a binding quote that needs a SEP-10 `token`. It has an
 *   `id` and `expiresAt`; `expired` turns `true` when that time passes. A new
 *   firm quote is only requested when you call `refetch()`.
 *
 * Components asking for the same price share one request.
 *
 * @example
 * const { quote } = useSep38Quote({
 *   homeDomain: "testanchor.stellar.org",
 *   sellAsset: "iso4217:USD",
 *   buyAsset: "stellar:USDC:G...",
 *   sellAmount: "100",
 * })
 */
export function useSep38Quote({
  homeDomain,
  type = "indicative",
  token,
  enabled = true,
  staleTime,
  ...request
}: UseSep38QuoteOptions): UseSep38QuoteReturn {
  const { queryStore } = useStellarContext()
  const { anchor, loading: anchorLoading, error: anchorError } = useAnchor({ homeDomain })

  const params = { quoteServer: anchor?.quoteServer ?? null, type, request, token }
  const validationError = anchor ? validateSep38Request(params) : null
  const ready = enabled && Boolean(anchor) && !validationError

  const extras = [
    request.sellDeliveryMethod ?? "",
    request.buyDeliveryMethod ?? "",
    request.countryCode ?? "",
    request.expireAfter?.toISOString() ?? "",
  ].join("|")

  const queryKey = ready
    ? anchorQuoteKey(
        params.quoteServer!,
        type,
        request.sellAsset,
        request.buyAsset,
        request.sellAmount,
        request.buyAmount,
        request.context ?? "sep6",
        extras,
        type === "firm" && token ? (sep10Subject(token) ?? "authenticated") : undefined
      )
    : (["anchorQuote", "disabled"] as const)

  const {
    data: quote,
    loading,
    error: rawError,
    refetch,
  } = useQuery<Sep38Quote>({
    queryKey,
    queryFn: () => fetchSep38Quote(params),
    store: queryStore,
    // A firm quote is a commitment from the anchor: never replace it on its own.
    staleTime: type === "firm" ? Infinity : staleTime,
    maxRetries: type === "firm" ? 0 : undefined,
    enabled: ready,
  })

  const shown = ready ? quote : null
  const expiresAt = shown?.expiresAt ?? null
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setNow(Date.now())
    if (!expiresAt) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      const remaining = expiresAt.getTime() - Date.now()
      if (remaining > 0) {
        timer = setTimeout(schedule, Math.min(remaining, MAX_TIMEOUT))
        return
      }
      setNow(Date.now())
    }
    schedule()
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [expiresAt])

  const error = anchorError ?? validationError ?? (rawError ? toStellarError(rawError) : null)

  return {
    quote: shown,
    expiresAt,
    expired: Boolean(expiresAt && expiresAt.getTime() <= now),
    loading: anchorLoading || (ready && loading),
    error,
    refetch,
  }
}
