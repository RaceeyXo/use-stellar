/**
 * Query key builders for every fetching hook.
 *
 * A key must include every dimension that changes the result:
 * - The resolved horizonUrl (not just network name, so a custom private node
 *   is never conflated with the public SDF endpoint).
 * - The network name (belt-and-suspenders; the URL alone is sufficient but the
 *   name makes keys readable in DevTools / logs).
 * - Every caller-controlled parameter (address, limit, order, cursor, etc.).
 *
 * Keys are plain JavaScript arrays. They are serialised to a string by the
 * store, but the array form is used here so each segment is visible and
 * diff-able in tests.
 */

// ── Horizon-backed hooks ────────────────────────────────────────────────────

/** useBalance, useAccount, useAccountExists — all call server.loadAccount */
export function accountKey(
  horizonUrl: string,
  network: string,
  address: string
): readonly unknown[] {
  return ["account", horizonUrl, network, address] as const
}

/** useLiquidityPool — one AMM pool by id */
export function liquidityPoolKey(
  horizonUrl: string,
  network: string,
  poolId: string
): readonly unknown[] {
  return ["liquidityPool", horizonUrl, network, poolId] as const
}

/** useTransaction */
export function transactionKey(
  horizonUrl: string,
  network: string,
  hash: string
): readonly unknown[] {
  return ["transaction", horizonUrl, network, hash] as const
}

/** useTransactionHistory */
export function transactionHistoryKey(
  horizonUrl: string,
  network: string,
  address: string,
  limit: number,
  order: string,
  cursor: string | undefined
): readonly unknown[] {
  return ["transactionHistory", horizonUrl, network, address, limit, order, cursor ?? ""] as const
}

/** usePayments */
export function paymentsKey(
  horizonUrl: string,
  network: string,
  address: string,
  limit: number,
  order: string,
  cursor: string | undefined
): readonly unknown[] {
  return ["payments", horizonUrl, network, address, limit, order, cursor ?? ""] as const
}

/** useOperations — scoped to an account or to one transaction */
export function operationsKey(
  horizonUrl: string,
  network: string,
  scope: "account" | "transaction",
  id: string,
  limit: number,
  order: string,
  cursor: string | undefined
): readonly unknown[] {
  return ["operations", horizonUrl, network, scope, id, limit, order, cursor ?? ""] as const
}

/** usePaymentPaths */
export function paymentPathsKey(
  horizonUrl: string,
  network: string,
  mode: string,
  sourceAsset: string,
  destinationAsset: string,
  amount: string,
  addressFilter: string | undefined
): readonly unknown[] {
  return [
    "paymentPaths",
    horizonUrl,
    network,
    mode,
    sourceAsset,
    destinationAsset,
    amount,
    addressFilter ?? "",
  ] as const
}

/** useAsset */
export function assetKey(
  horizonUrl: string,
  network: string,
  code: string,
  issuer: string
): readonly unknown[] {
  return ["asset", horizonUrl, network, code, issuer] as const
}

/** useClaimableBalance */
export function claimableBalanceKey(
  horizonUrl: string,
  network: string,
  address: string
): readonly unknown[] {
  return ["claimableBalance", horizonUrl, network, address] as const
}

/** useFederationLookup — no Horizon URL, goes through federation server */
export function federationKey(address: string): readonly unknown[] {
  return ["federation", address] as const
}

/** useTrades */
export function tradesKey(
  horizonUrl: string,
  network: string,
  address: string,
  baseAsset: string,
  counterAsset: string,
  limit: number,
  order: string
): readonly unknown[] {
  return ["trades", horizonUrl, network, address, baseAsset, counterAsset, limit, order] as const
}

/**
 * useTradeAggregations. `start` and `end` are milliseconds already rounded to
 * the resolution, so a fresh `Date` on every render gives the same key.
 */
export function tradeAggregationsKey(
  horizonUrl: string,
  network: string,
  baseAsset: string,
  counterAsset: string,
  resolution: number,
  start: number,
  end: number
): readonly unknown[] {
  return [
    "tradeAggregations",
    horizonUrl,
    network,
    baseAsset,
    counterAsset,
    resolution,
    start,
    end,
  ] as const
}

/** useToken — one account's balance of a SEP-41 token. */
export function tokenBalanceKey(
  sorobanUrl: string | undefined,
  network: string,
  contractId: string,
  address: string
): readonly unknown[] {
  return ["token", "balance", sorobanUrl ?? null, network, contractId, address] as const
}

/** useToken — a SEP-41 token's name, symbol and decimals. */
export function tokenMetadataKey(
  sorobanUrl: string | undefined,
  network: string,
  contractId: string
): readonly unknown[] {
  return ["token", "metadata", sorobanUrl ?? null, network, contractId] as const
}

/**
 * useSorobanContract
 *
 * `decoder` distinguishes a spec-aware call from a raw one: the same contract,
 * method and arguments decode to different shapes through `funcResToNative`
 * than through `scValToNative`, so the two must not share a cache entry.
 */
export function sorobanContractKey(
  sorobanUrl: string | undefined,
  network: string,
  contractId: string,
  method: string,
  argsKey: string,
  source: string,
  decoder: "spec" | "raw"
): readonly unknown[] {
  return [
    "sorobanContract",
    sorobanUrl ?? null,
    network,
    contractId,
    method,
    argsKey,
    source,
    decoder,
  ] as const
}

/**
 * useContractData
 *
 * `storageKey` is the base64 XDR of the entry's `xdr.ScVal` key, so two calls
 * with equal keys share one entry however the ScVal objects were built.
 */
export function contractDataKey(
  sorobanUrl: string | undefined,
  network: string,
  contractId: string,
  storageKey: string,
  durability: string
): readonly unknown[] {
  return ["contractData", sorobanUrl ?? null, network, contractId, storageKey, durability] as const
}

/**
 * useSep38Quote — no Horizon URL, goes to the anchor's quote server.
 *
 * `account` separates firm quotes, which belong to the authenticated account;
 * it is the SEP-10 token's subject, never the token itself.
 */
export function anchorQuoteKey(
  quoteServer: string,
  type: string,
  sellAsset: string,
  buyAsset: string,
  sellAmount: string | undefined,
  buyAmount: string | undefined,
  context: string,
  extras: string,
  account: string | undefined
): readonly unknown[] {
  return [
    "anchorQuote",
    quoteServer,
    type,
    sellAsset,
    buyAsset,
    sellAmount ?? "",
    buyAmount ?? "",
    context,
    extras,
    account ?? "",
  ] as const
}

// ── Serialisation ────────────────────────────────────────────────────────────

/**
 * Serialise a query key array to a stable string for use as a Map key.
 *
 * `JSON.stringify` covers all the primitives we put in these arrays.
 */
export function serializeKey(key: readonly unknown[]): string {
  return JSON.stringify(key)
}
