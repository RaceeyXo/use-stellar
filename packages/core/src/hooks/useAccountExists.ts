import { useStellarContext } from "../context/StellarProvider"
import { isValidStellarAddress } from "../utils"
import { toStellarError } from "../errors"
import { useQuery } from "../cache"
import { fetchAccount, accountKey } from "../queries/account"
import type { AccountInfo, UseAccountExistsOptions, UseAccountExistsReturn } from "../types"

/**
 * Checks whether a Stellar account exists on the ledger.
 *
 * Reads the same cache entry as useAccount and useBalance: one `fetchAccount`
 * under `accountKey`, so the three share one request and one data shape. A
 * 404 (`ACCOUNT_NOT_FOUND`) means the address is not funded, not an error.
 *
 * @example
 * const { exists, reason } = useAccountExists({ address: "G..." })
 */
export function useAccountExists({
  address,
  staleTime,
}: UseAccountExistsOptions & { staleTime?: number } = {}): UseAccountExistsReturn {
  const { network, networkConfig, queryStore } = useStellarContext()

  // Validate format before hitting the network.
  const formatValid = !address || isValidStellarAddress(address)

  const queryKey =
    address && formatValid
      ? accountKey(networkConfig.horizonUrl, network, address)
      : (["accountExists", "disabled"] as const)

  const {
    data,
    loading,
    error: rawError,
    refetch,
  } = useQuery<AccountInfo>({
    queryKey,
    queryFn: async () => fetchAccount(networkConfig, { address: address! }),
    store: queryStore,
    staleTime,
    enabled: Boolean(address) && formatValid,
  })

  // Handle invalid format without touching the cache.
  if (address && !formatValid) {
    return {
      exists: false,
      reason: "invalid_format",
      loading: false,
      error: null,
      refetch,
    }
  }

  // No address → idle
  if (!address) {
    return {
      exists: null,
      reason: "idle",
      loading: false,
      error: null,
      refetch,
    }
  }

  const error = rawError ? toStellarError(rawError) : null

  if (error?.code === "ACCOUNT_NOT_FOUND") {
    return { exists: false, reason: "not_funded", loading, error: null, refetch }
  }

  return {
    exists: data ? true : null,
    reason: data ? "exists" : "idle",
    loading,
    error,
    refetch,
  }
}
