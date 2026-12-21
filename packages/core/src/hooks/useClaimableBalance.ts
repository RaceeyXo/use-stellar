import { useCallback, useEffect, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { toStellarError } from "../errors"
import { useQuery } from "../cache"
import {
  fetchClaimableBalancePage,
  claimableBalanceKey,
  type ClaimableBalancePage,
} from "../queries/claimableBalance"
import type { ClaimableBalance, StellarError } from "../types"

export interface UseClaimableBalanceOptions {
  address?: string | null
  limit?: number
  staleTime?: number
  maxRetries?: number
}

export interface UseClaimableBalanceReturn {
  balances: ClaimableBalance[]
  loading: boolean
  error: StellarError | null
  isStale: boolean
  refetch: () => void
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
}

export function useClaimableBalance({
  address,
  limit = 10,
  staleTime,
  maxRetries,
}: UseClaimableBalanceOptions = {}): UseClaimableBalanceReturn {
  const { network, networkConfig, wallet, queryStore } = useStellarContext()
  const resolvedAddress = address ?? wallet.address
  const queryKey = resolvedAddress
    ? claimableBalanceKey(networkConfig.horizonUrl, network, resolvedAddress, limit)
    : (["claimableBalance", "disabled"] as const)
  const [page, setPage] = useState<ClaimableBalancePage | null>(null)
  const [navigating, setNavigating] = useState(false)

  const query = useQuery<ClaimableBalancePage>({
    queryKey,
    queryFn: () => fetchClaimableBalancePage(networkConfig, { address: resolvedAddress!, limit }),
    store: queryStore,
    staleTime,
    enabled: Boolean(resolvedAddress),
    maxRetries,
  })
  useEffect(() => setPage(null), [networkConfig.horizonUrl, network, resolvedAddress, limit])
  const current = page ?? query.data

  const navigate = useCallback(async (direction: "next" | "prev") => {
    const loader = direction === "next" ? current?.next : current?.prev
    if (!loader) return
    setNavigating(true)
    try { setPage(await loader()) } finally { setNavigating(false) }
  }, [current])

  const error = query.error ? toStellarError(query.error) : null
  const balances = current?.balances ?? []
  return {
    balances,
    loading: query.loading || navigating,
    error,
    isStale: Boolean(error && balances.length),
    refetch: () => { setPage(null); query.refetch() },
    fetchNext: () => navigate("next"),
    fetchPrev: () => navigate("prev"),
    hasNext: current?.hasNext ?? false,
    hasPrev: current?.hasPrev ?? false,
  }
}
