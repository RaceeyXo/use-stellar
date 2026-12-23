import { createStellarError, toStellarError } from "../errors"
import { anchorQuoteKey } from "../cache/keys"
import type { StellarErrorCode } from "../errors"
import type { Sep38Fee, Sep38Quote, Sep38QuoteRequest, Sep38QuoteType } from "../types"
import { stripTrailingSlashes } from "../utils/url"

export { anchorQuoteKey }

export interface FetchSep38QuoteParams {
  /** `AnchorInfo.quoteServer` from `fetchAnchorInfo`. */
  quoteServer: string | null
  type: Sep38QuoteType
  request: Sep38QuoteRequest
  /** SEP-10 JWT. Required for a firm quote, optional for an indicative price. */
  token?: string | null
}

interface Sep38Response {
  id?: string
  expires_at?: string
  price?: string
  total_price?: string
  sell_asset?: string
  sell_amount?: string
  buy_asset?: string
  buy_amount?: string
  fee?: Sep38Fee
  error?: string
}

/** The `sub` claim of a SEP-10 JWT: the authenticated account. */
export function sep10Subject(token: string): string | undefined {
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
    if (typeof atob !== "function") return undefined
    const payload = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="))) as {
      sub?: unknown
    }
    return typeof payload.sub === "string" ? payload.sub : undefined
  } catch {
    return undefined
  }
}

/** Checks a request before anything is sent. Returns the error, or `null`. */
export function validateSep38Request(params: FetchSep38QuoteParams) {
  const { quoteServer, type, request, token } = params
  if (!quoteServer) {
    return createStellarError(
      "VALIDATION_ERROR",
      "This anchor does not support SEP-38 quotes: its stellar.toml has no ANCHOR_QUOTE_SERVER."
    )
  }
  if (!request.sellAsset || !request.buyAsset) {
    return createStellarError("VALIDATION_ERROR", "Pass both `sellAsset` and `buyAsset`.")
  }
  if (Boolean(request.sellAmount) === Boolean(request.buyAmount)) {
    return createStellarError(
      "VALIDATION_ERROR",
      "Pass exactly one of `sellAmount` and `buyAmount`."
    )
  }
  if (type === "firm" && !token) {
    return createStellarError(
      "VALIDATION_ERROR",
      "A firm quote needs a SEP-10 token. Authenticate with useSep10Auth and pass its `token`."
    )
  }
  return null
}

function codeForStatus(status: number): StellarErrorCode {
  if (status === 429) return "RATE_LIMITED"
  if (status === 404) return "NOT_FOUND"
  if (status >= 400 && status < 500) return "VALIDATION_ERROR"
  return "NETWORK_ERROR"
}

function toQuote(
  type: Sep38QuoteType,
  body: Sep38Response,
  request: Sep38QuoteRequest
): Sep38Quote {
  const expiresAt = body.expires_at ? new Date(body.expires_at) : null
  return {
    type,
    id: type === "firm" ? (body.id ?? null) : null,
    price: body.price ?? "",
    totalPrice: body.total_price ?? "",
    sellAsset: body.sell_asset ?? request.sellAsset,
    sellAmount: body.sell_amount ?? "",
    buyAsset: body.buy_asset ?? request.buyAsset,
    buyAmount: body.buy_amount ?? "",
    fee: body.fee ?? null,
    expiresAt: expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt : null,
  }
}

/**
 * Asks an anchor's SEP-38 quote server for a price.
 *
 * - `indicative`: `GET /price`, an estimate. A token is sent when given.
 * - `firm`: `POST /quote`, a binding quote with an `id` and `expiresAt`.
 *   Needs a SEP-10 token.
 *
 * Amounts stay strings. Framework-neutral: no React, no cache access.
 */
export async function fetchSep38Quote(
  params: FetchSep38QuoteParams,
  options: { signal?: AbortSignal } = {}
): Promise<Sep38Quote> {
  const invalid = validateSep38Request(params)
  if (invalid) throw invalid

  const { type, request, token } = params
  const base = stripTrailingSlashes(params.quoteServer!)
  const context = request.context ?? "sep6"
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`

  try {
    let response: Response
    if (type === "firm") {
      headers["Content-Type"] = "application/json"
      response = await fetch(`${base}/quote`, {
        method: "POST",
        headers,
        signal: options.signal,
        body: JSON.stringify({
          sell_asset: request.sellAsset,
          buy_asset: request.buyAsset,
          sell_amount: request.sellAmount,
          buy_amount: request.buyAmount,
          context,
          sell_delivery_method: request.sellDeliveryMethod,
          buy_delivery_method: request.buyDeliveryMethod,
          country_code: request.countryCode,
          expire_after: request.expireAfter?.toISOString(),
        }),
      })
    } else {
      const url = new URL(`${base}/price`)
      const query: Record<string, string | undefined> = {
        sell_asset: request.sellAsset,
        buy_asset: request.buyAsset,
        sell_amount: request.sellAmount,
        buy_amount: request.buyAmount,
        context,
        sell_delivery_method: request.sellDeliveryMethod,
        buy_delivery_method: request.buyDeliveryMethod,
        country_code: request.countryCode,
      }
      for (const [name, value] of Object.entries(query)) {
        if (value) url.searchParams.set(name, value)
      }
      response = await fetch(url.toString(), { headers, signal: options.signal })
    }

    const body = (await response.json().catch(() => ({}))) as Sep38Response
    if (!response.ok) {
      const reason = typeof body.error === "string" ? `: ${body.error}` : ""
      throw createStellarError(
        codeForStatus(response.status),
        `The quote server responded ${response.status}${reason}`,
        { raw: { response: { status: response.status } } }
      )
    }
    return toQuote(type, body, request)
  } catch (err) {
    if (options.signal?.aborted) throw err
    throw toStellarError(err) ?? err
  }
}
