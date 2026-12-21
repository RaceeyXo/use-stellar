// packages/core/src/hooks/usePaymentHistory.ts
import { isIssuedAsset } from "../utils"

import { useEffect, useRef, useState, useCallback } from "react"
import { usePayments } from "./usePayments"
import { useStellarContext } from "../context/StellarProvider"
import { filterPayments } from "../queries/payments"
import type { UsePaymentHistoryOptions, UsePaymentHistoryReturn, NormalizedPayment } from "../types"

export function usePaymentHistory({
  address,
  limit = 10,
  order = "desc",
  cursor,
  direction = "all",
  asset = "all",
  maxAccumulationPages = 5,
  maxRetries,
}: UsePaymentHistoryOptions = {}): UsePaymentHistoryReturn {
  const { network, networkConfig, wallet } = useStellarContext()
  const resolvedAddress = address ?? wallet.address
  const [accumulatedPayments, setAccumulatedPayments] = useState<NormalizedPayment[]>([])
  const [accumulationBoundHit, setAccumulationBoundHit] = useState(false)
  const [isAccumulating, setIsAccumulating] = useState(false)

  // Track the number of underlying pages fetched for the current accumulation cycle
  const pagesFetchedRef = useRef(0)
  // Track seen IDs to prevent duplicates during accumulation
  const seenIdsRef = useRef<Set<string>>(new Set())

  const basePayments = usePayments({ address, limit, order, cursor, maxRetries })

  // Memoize on primitives to prevent inline object props (like asset={{ code, issuer }}) from breaking identity
  const assetFilter = isIssuedAsset(asset) ? `${asset.code}-${asset.issuer}` : String(asset)

  // 1. Reset state when query parameters change
  const queryParamsKey = `${networkConfig.horizonUrl}-${network}-${resolvedAddress}-${limit}-${order}-${direction}-${assetFilter}`
  const resetAccumulation = useCallback(() => {
    setAccumulatedPayments([])
    setAccumulationBoundHit(false)
    setIsAccumulating(false)
    pagesFetchedRef.current = 0
    seenIdsRef.current = new Set()
  }, [])
  useEffect(() => {
    resetAccumulation()
  }, [queryParamsKey, resetAccumulation])

  // 2. Accumulation loop
  useEffect(() => {
    if (basePayments.loading || basePayments.error) return

    const unseen = basePayments.payments.filter(p => !seenIdsRef.current.has(p.id))
    const newMatches = filterPayments(unseen, { direction, asset })

    if (newMatches.length > 0 || basePayments.payments.length > 0) {
      newMatches.forEach(p => seenIdsRef.current.add(p.id))
      setAccumulatedPayments(prev => [...prev, ...newMatches])
    }

    // Check if we need more pages to fulfill the limit
    const totalMatches = seenIdsRef.current.size
    pagesFetchedRef.current += 1

    if (totalMatches < limit && basePayments.hasNext) {
      if (pagesFetchedRef.current >= maxAccumulationPages) {
        setAccumulationBoundHit(true)
        setIsAccumulating(false)
      } else {
        setIsAccumulating(true)
        basePayments.fetchNext() // keep digging
      }
    } else {
      setIsAccumulating(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    basePayments.payments,
    basePayments.loading,
    basePayments.error,
    limit,
    direction,
    assetFilter,
    maxAccumulationPages,
  ])

  const fetchNext = useCallback(async () => {
    if (basePayments.hasNext && !isAccumulating) {
      pagesFetchedRef.current = 0
      setAccumulationBoundHit(false)
      setIsAccumulating(true)
      seenIdsRef.current.clear() // Clear to accumulate the *next* `limit` batch
      setAccumulatedPayments([])
      await basePayments.fetchNext()
    }
  }, [basePayments, isAccumulating])

  // hasNext must solely depend on the source record availability, not the match count
  const hasNext = basePayments.hasNext

  const refetch = useCallback(() => {
    resetAccumulation()
    basePayments.refetch()
  }, [basePayments, resetAccumulation])

  const fetchPrev = useCallback(async () => {
    resetAccumulation()
    await basePayments.fetchPrev()
  }, [basePayments, resetAccumulation])

  return {
    payments: accumulatedPayments,
    loading: basePayments.loading || isAccumulating,
    error: basePayments.error,
    refetch,
    fetchNext,
    fetchPrev,
    hasNext,
    hasPrev: basePayments.hasPrev,
    accumulationBoundHit,
  }
}
