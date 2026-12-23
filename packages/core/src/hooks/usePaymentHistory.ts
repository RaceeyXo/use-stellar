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
  const [accumulationBoundHit, setAccumulationBoundHit] = useState(false)
  const [isAccumulating, setIsAccumulating] = useState(false)

  // Track the number of underlying pages fetched for the current accumulation cycle
  const pagesFetchedRef = useRef(0)
  // Track seen IDs to prevent duplicates during accumulation
  const seenIdsRef = useRef<Set<string>>(new Set())
  // Set by refetch() and fetchPrev(): the next page that arrives replaces the
  // list instead of being appended to it. Until then the current list stays
  // visible, so a refetch skipped while offline does not blank it.
  const replaceOnNextPageRef = useRef(false)

  const basePayments = usePayments({ address, limit, order, cursor, maxRetries })

  // Memoize on primitives to prevent inline object props (like asset={{ code, issuer }}) from breaking identity
  const assetFilter = isIssuedAsset(asset) ? `${asset.code}-${asset.issuer}` : String(asset)

  // 1. Reset state when query parameters change. The key uses the resolved
  // address (the wallet's when `address` is omitted), the network, the Horizon
  // URL and the cursor, so an account, network or cursor change starts a clean
  // list instead of mixing pages from two windows.
  const queryParamsKey = `${networkConfig.horizonUrl}-${network}-${resolvedAddress}-${limit}-${order}-${direction}-${assetFilter}-${cursor ?? ""}`
  const keyRef = useRef(queryParamsKey)
  keyRef.current = queryParamsKey
  // The list is stored with the key it was collected for. On the render where
  // the key changes, before the reset effect runs, the old list is already
  // hidden, so one account's payments never show for another.
  const [accumulated, setAccumulated] = useState<{ key: string; payments: NormalizedPayment[] }>(
    () => ({ key: queryParamsKey, payments: [] })
  )
  const resetAccumulation = useCallback(() => {
    replaceOnNextPageRef.current = false
    setAccumulated({ key: keyRef.current, payments: [] })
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

    const replace = replaceOnNextPageRef.current
    if (replace) {
      replaceOnNextPageRef.current = false
      seenIdsRef.current = new Set()
      pagesFetchedRef.current = 0
      setAccumulationBoundHit(false)
    }

    const unseen = basePayments.payments.filter(p => !seenIdsRef.current.has(p.id))
    const newMatches = filterPayments(unseen, { direction, asset })

    if (replace || newMatches.length > 0 || basePayments.payments.length > 0) {
      newMatches.forEach(p => seenIdsRef.current.add(p.id))
      setAccumulated(prev => ({
        key: prev.key,
        payments: replace ? newMatches : [...prev.payments, ...newMatches],
      }))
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
      setAccumulated(prev => ({ key: prev.key, payments: [] }))
      await basePayments.fetchNext()
    }
  }, [basePayments, isAccumulating])

  // hasNext must solely depend on the source record availability, not the match count
  const hasNext = basePayments.hasNext

  // Both start a clean list when their page arrives: appending would duplicate
  // a refetched page, and would add the previous page after the current one.
  const refetch = useCallback(() => {
    replaceOnNextPageRef.current = true
    basePayments.refetch()
  }, [basePayments])

  const fetchPrev = useCallback(async () => {
    replaceOnNextPageRef.current = true
    await basePayments.fetchPrev()
  }, [basePayments])

  return {
    payments: accumulated.key === queryParamsKey ? accumulated.payments : [],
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
