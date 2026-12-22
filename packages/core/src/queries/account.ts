import { getHorizonServer, parseHorizonBalance } from "../utils"
import { toStellarError } from "../errors"
import { accountKey } from "../cache/keys"
import type { AccountInfo, NetworkConfig, UseAccountExistsReturn } from "../types"

export { accountKey }

/**
 * Decodes Horizon's `data_attr` (base64 values) into UTF-8 text keyed by name.
 * Used by every fetcher that fills the shared account cache entry, so they all
 * store the same shape.
 */
export function decodeDataEntries(
  raw?: Record<string, string> | null
): Record<string, string> | undefined {
  const names = Object.keys(raw ?? {})
  if (!raw || names.length === 0) return undefined
  const entries: Record<string, string> = {}
  for (const name of names) {
    entries[name] = new TextDecoder().decode(base64ToBytes(raw[name]!))
  }
  return entries
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export async function fetchAccount(
  networkConfig: NetworkConfig,
  params: { address: string },
  options: { signal?: AbortSignal } = {}
): Promise<AccountInfo> {
  const { address } = params
  try {
    const server = getHorizonServer(networkConfig)
    const raw = await server.loadAccount(address)

    return {
      address: raw.id,
      sequence: raw.sequenceNumber(),
      balances: raw.balances.map(parseHorizonBalance),
      subentryCount: raw.subentry_count,
      thresholds: {
        lowThreshold: raw.thresholds.low_threshold,
        medThreshold: raw.thresholds.med_threshold,
        highThreshold: raw.thresholds.high_threshold,
      },
      signers: raw.signers.map((s: { key: string; weight: number; type: string }) => ({
        key: s.key,
        weight: s.weight,
        type: s.type,
      })),
      data: decodeDataEntries(raw.data_attr),
    } satisfies AccountInfo
  } catch (err) {
    if (options.signal?.aborted) throw err
    const stellarError = toStellarError(err, { notFoundCode: "ACCOUNT_NOT_FOUND" })
    throw stellarError ?? err
  }
}

export async function fetchAccountExists(
  networkConfig: NetworkConfig,
  params: { address: string },
  options: { signal?: AbortSignal } = {}
): Promise<{ exists: boolean; reason: UseAccountExistsReturn["reason"] }> {
  const { address } = params
  try {
    const server = getHorizonServer(networkConfig)
    await server.loadAccount(address)
    return { exists: true, reason: "exists" as const }
  } catch (err) {
    if (options.signal?.aborted) throw err
    const stellarError = toStellarError(err, { notFoundCode: "ACCOUNT_NOT_FOUND" })
    if (stellarError?.code === "ACCOUNT_NOT_FOUND") {
      return { exists: false, reason: "not_funded" as const }
    }
    throw stellarError ?? err
  }
}
