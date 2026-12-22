import { Federation } from "@stellar/stellar-sdk"
import { createStellarError, toStellarError } from "../errors"
import { federationKey } from "../cache/keys"
import type { FederationRecord } from "../types"

export { federationKey }
export type { FederationRecord }

const FEDERATION_ADDRESS_RE = /^[^*]+\*[^*]+$/

export function validateFederationAddress(address: string) {
  return FEDERATION_ADDRESS_RE.test(address)
    ? null
    : createStellarError("VALIDATION_ERROR", "Federated address must be in the form name*domain.")
}

export async function fetchFederationLookup(
  params: { address: string },
  options: { signal?: AbortSignal } = {}
): Promise<FederationRecord> {
  const { address } = params
  try {
    const raw = await Federation.Server.resolve(address)
    return {
      stellarAddress: address,
      accountId: raw.account_id,
      memoType: raw.memo_type ?? undefined,
      memo: raw.memo ?? undefined,
    }
  } catch (err) {
    if (options.signal?.aborted) throw err
    const stellarError = toStellarError(err)
    throw stellarError ?? err
  }
}
