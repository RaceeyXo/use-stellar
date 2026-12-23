import { getHorizonServer } from "../utils"
import { createStellarError, toStellarError } from "../errors"
import type { Asset, NetworkConfig, NormalizedOperation, RawOperationRecord } from "../types"
import { keepHiddenRecord, splitOverfetchedPage, type HorizonPage } from "./pagination"

export interface FetchOperationsPageParams {
  /** Account whose operations to list. */
  address?: string | null
  /** List the operations of one transaction instead. Wins over `address`. */
  transactionHash?: string | null
  limit: number
  order: "asc" | "desc"
  cursor?: string
}

export interface OperationsPageResult {
  records: NormalizedOperation[]
  nextCursor: () => Promise<HorizonPage<RawOperationRecord>>
  prevCursor: () => Promise<HorizonPage<RawOperationRecord>>
  hasNext: boolean
  hasPrev: boolean
}

interface OperationsQuery {
  forAccount: (id: string) => OperationsQuery
  forTransaction: (hash: string) => OperationsQuery
  limit: (n: number) => OperationsQuery
  order: (order: "asc" | "desc") => OperationsQuery
  cursor: (cursor: string) => OperationsQuery
  call: () => Promise<HorizonPage<RawOperationRecord>>
}

/**
 * Fetches one page of operations for an account or a transaction, normalized
 * by type. Framework-neutral: no React or Vue imports, no cache access.
 */
export async function fetchOperationsPage(
  networkConfig: NetworkConfig,
  params: FetchOperationsPageParams,
  options: { signal?: AbortSignal } = {}
): Promise<OperationsPageResult> {
  const { address, transactionHash, limit, order, cursor } = params
  try {
    if (!transactionHash && !address) {
      throw createStellarError(
        "VALIDATION_ERROR",
        "Pass an address or a transactionHash to list operations."
      )
    }
    const server = getHorizonServer(networkConfig)
    // Ask for one more than requested: see splitOverfetchedPage.
    const request = (pageOrder: "asc" | "desc", pageCursor?: string) => {
      const scoped = server.operations() as unknown as OperationsQuery
      let query = (
        transactionHash ? scoped.forTransaction(transactionHash) : scoped.forAccount(address!)
      )
        .limit(limit + 1)
        .order(pageOrder)
      if (pageCursor) query = query.cursor(pageCursor)
      return query.call()
    }

    const res = keepHiddenRecord(
      await request(order, cursor),
      limit,
      order,
      (pageCursor, pageOrder) => request(pageOrder, pageCursor)
    )
    const { records, hasNext, hasPrev } = splitOverfetchedPage(res.records, limit, !!cursor)

    return {
      records: records.map(normalizeOperation),
      nextCursor: () => res.next(),
      prevCursor: () => res.prev(),
      hasNext,
      hasPrev,
    }
  } catch (err) {
    if (options.signal?.aborted) throw err
    throw toStellarError(err) ?? err
  }
}

function str(value: unknown): string {
  return value === undefined || value === null ? "" : String(value)
}

function num(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined
}

/** Reads an asset from a record's `<prefix>asset_type/_code/_issuer` fields. */
function assetFrom(record: RawOperationRecord, prefix = ""): Asset {
  const type = record[`${prefix}asset_type`]
  if (type === "native") return "XLM"
  if (type === "liquidity_pool_shares") return "liquidity_pool_shares"
  return {
    code: str(record[`${prefix}asset_code`]),
    issuer: str(record[`${prefix}asset_issuer`]),
  }
}

/**
 * Converts a raw Horizon operation record into a {@link NormalizedOperation}.
 * A type it does not know comes back as `type: "unknown"` with the record in
 * `raw`; it never throws.
 */
export function normalizeOperation(record: RawOperationRecord): NormalizedOperation {
  const base = {
    id: str(record.id),
    pagingToken: str(record.paging_token),
    txHash: str(record.transaction_hash),
    sourceAccount: str(record.source_account),
    createdAt: str(record.created_at),
    successful: record.transaction_successful !== false,
    raw: record,
  }

  switch (record.type) {
    case "payment":
      return {
        ...base,
        type: "payment",
        from: str(record.from),
        to: str(record.to),
        amount: str(record.amount),
        asset: assetFrom(record),
      }
    case "create_account":
      return {
        ...base,
        type: "create_account",
        funder: str(record.funder),
        account: str(record.account),
        startingBalance: str(record.starting_balance),
      }
    case "account_merge":
      return { ...base, type: "account_merge", into: str(record.into) }
    case "path_payment_strict_receive":
    case "path_payment_strict_send":
      return {
        ...base,
        type: record.type,
        from: str(record.from),
        to: str(record.to),
        amount: str(record.amount),
        asset: assetFrom(record),
        sourceAmount: str(record.source_amount),
        sourceAsset: assetFrom(record, "source_"),
      }
    case "change_trust": {
      const asset = assetFrom(record)
      return {
        ...base,
        type: "change_trust",
        trustor: str(record.trustor),
        asset,
        ...(asset === "liquidity_pool_shares"
          ? { liquidityPoolId: str(record.liquidity_pool_id) }
          : {}),
        limit: str(record.limit),
        removed: Number(record.limit) === 0,
      }
    }
    case "manage_sell_offer":
    case "manage_buy_offer":
    case "create_passive_sell_offer":
      return {
        ...base,
        type: record.type,
        offerId: str(record.offer_id),
        amount: str(record.amount),
        price: str(record.price),
        selling: assetFrom(record, "selling_"),
        buying: assetFrom(record, "buying_"),
      }
    case "set_options": {
      const low = num(record.low_threshold)
      const medium = num(record.med_threshold)
      const high = num(record.high_threshold)
      const hasThresholds = low !== undefined || medium !== undefined || high !== undefined
      return {
        ...base,
        type: "set_options",
        homeDomain: typeof record.home_domain === "string" ? record.home_domain : undefined,
        masterKeyWeight: num(record.master_key_weight),
        thresholds: hasThresholds ? { low, medium, high } : undefined,
        signer:
          typeof record.signer_key === "string"
            ? { key: record.signer_key, weight: num(record.signer_weight) ?? 0 }
            : undefined,
        setFlags: Array.isArray(record.set_flags_s) ? record.set_flags_s.map(String) : [],
        clearFlags: Array.isArray(record.clear_flags_s) ? record.clear_flags_s.map(String) : [],
      }
    }
    case "invoke_host_function":
      return {
        ...base,
        type: "invoke_host_function",
        function: str(record.function),
        contractId: typeof record.address === "string" && record.address ? record.address : null,
        parameters: Array.isArray(record.parameters)
          ? (record.parameters as { type: string; value: string }[])
          : [],
        balanceChanges: Array.isArray(record.asset_balance_changes)
          ? record.asset_balance_changes
          : [],
      }
    default:
      return { ...base, type: "unknown", rawType: str(record.type) }
  }
}
