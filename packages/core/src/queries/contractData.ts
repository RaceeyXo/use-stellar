import { Contract, scValToNative, xdr } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors"
import type {
  ContractDataDurability,
  ContractDataEntry,
  ContractDataOptions,
  NetworkConfig,
} from "../types"
import { createSorobanServer, isScVal, isValidContractId } from "./soroban"

/**
 * The base64 XDR of an ScVal-like value, or `null` when it is not one. Accepts
 * an ScVal from SDK 17 (`toXdr`) or from an app still on an older SDK
 * (`toXDR`), so a cache key built from either matches.
 */
export function scValToBase64(value: unknown): string | null {
  const v = value as { toXdr?: (format: "base64") => string; toXDR?: (format: "base64") => string }
  if (typeof v?.toXdr === "function") return v.toXdr("base64")
  if (typeof v?.toXDR === "function") return v.toXDR("base64")
  return null
}

const DURABILITIES: Record<ContractDataDurability, xdr.ContractDataDurability> = {
  persistent: xdr.ContractDataDurability.persistent,
  temporary: xdr.ContractDataDurability.temporary,
}

/**
 * Reads one contract storage entry straight from the ledger, with no method
 * call, and returns its decoded value and expiry.
 *
 * Framework-neutral: `useContractData` is a thin React adapter over it.
 *
 * The ledger key is built as `rpc.Server.getContractData()` builds it, but the
 * entry is fetched with `getLedgerEntries`: `getContractData` reports every
 * failure, a network outage included, as "not found", and a missing entry must
 * be told apart from a failed request.
 *
 * @returns The entry, or `null` when no entry exists for this key.
 * @throws {StellarError} `VALIDATION_ERROR` for an invalid contract ID, key or
 *         durability, or when no RPC URL is configured.
 */
export async function getContractData<T = unknown>(
  networkConfig: Pick<NetworkConfig, "sorobanUrl"> & { network?: string },
  options: ContractDataOptions
): Promise<ContractDataEntry<T> | null> {
  const { contractId, key, durability = "persistent" } = options
  const server = createSorobanServer(networkConfig)

  if (!isValidContractId(contractId)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid contract ID "${contractId}". Must be a C-prefixed 56-character Stellar address.`
    )
  }
  // An app can build the key with its own copy of the SDK, whose ScVal class
  // fails `instanceof` against ours. Any value that serialises to XDR is
  // decoded into this package's ScVal; anything else is a validation error.
  let scKey: xdr.ScVal
  try {
    scKey = isScVal(key) ? key : xdr.ScVal.fromXdr(scValToBase64(key) as string, "base64")
  } catch {
    throw createStellarError(
      "VALIDATION_ERROR",
      'The contract data key must be an xdr.ScVal, for example xdr.ScVal.scvSymbol("COUNTER").'
    )
  }
  if (!Object.prototype.hasOwnProperty.call(DURABILITIES, durability)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid durability "${String(durability)}". Use "persistent" or "temporary".`
    )
  }

  const ledgerKey = xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Contract(contractId).address().toScAddress(),
      key: scKey,
      durability: DURABILITIES[durability],
    })
  )

  const { entries } = await server.getLedgerEntries(ledgerKey)
  const entry = entries?.[0]
  if (!entry) return null

  if (entry.val.type !== "contractData") return null
  return {
    value: scValToNative(entry.val.contractData.val) as T,
    liveUntilLedger: entry.liveUntilLedgerSeq ?? null,
    lastModifiedLedger: entry.lastModifiedLedgerSeq ?? null,
  }
}
