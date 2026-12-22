import { useCallback, useReducer, useRef } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { useQuery } from "../cache/useQuery"
import { operationsKey } from "../cache/keys"
import { fetchOperationsPage, normalizeOperation } from "../queries/operations"
import { turnPage, type HorizonPage } from "../queries/pagination"
import { toStellarError } from "../errors"
import type {
  NormalizedOperation,
  RawOperationRecord,
  StellarError,
  UseOperationsOptions,
  UseOperationsReturn,
} from "../types"

type Loader = () => Promise<HorizonPage<RawOperationRecord>>

interface PageData {
  operations: NormalizedOperation[]
  hasNext: boolean
  hasPrev: boolean
}

interface PaginationState {
  queryKey: string
  operations: NormalizedOperation[] | null
  next: Loader | null
  prev: Loader | null
  hasNext: boolean | null
  hasPrev: boolean | null
  loading: boolean
  error: StellarError | null
}

type PaginationAction =
  | { type: "RESET"; queryKey: string }
  | { type: "FETCH_START"; queryKey: string }
  | {
      type: "FETCH_SUCCESS"
      queryKey: string
      operations: NormalizedOperation[]
      next: Loader | null
      prev: Loader | null
      hasNext: boolean
      hasPrev: boolean
      /** Page navigation only: keep the page on screen when the new one is empty. */
      keepCurrentWhenEmpty?: boolean
    }
  | { type: "FETCH_ERROR"; queryKey: string; error: StellarError }

const emptyState = (queryKey: string): PaginationState => ({
  queryKey,
  operations: null,
  next: null,
  prev: null,
  hasNext: null,
  hasPrev: null,
  loading: false,
  error: null,
})

function paginationReducer(state: PaginationState, action: PaginationAction): PaginationState {
  switch (action.type) {
    case "RESET":
      return emptyState(action.queryKey)
    case "FETCH_START":
      if (state.queryKey !== action.queryKey) return state
      return { ...state, loading: true, error: null }
    case "FETCH_SUCCESS":
      if (state.queryKey !== action.queryKey) return state
      return {
        ...state,
        loading: false,
        operations:
          action.keepCurrentWhenEmpty && action.operations.length === 0
            ? state.operations
            : action.operations,
        next: action.next,
        prev: action.prev,
        hasNext: action.hasNext,
        hasPrev: action.hasPrev,
      }
    case "FETCH_ERROR":
      if (state.queryKey !== action.queryKey) return state
      return { ...state, loading: false, error: action.error, operations: [] }
    default:
      return state
  }
}

/**
 * Fetches every operation of an account, or of one transaction, with
 * pagination. Each entry is normalized by type; types the library does not
 * know come through as `type: "unknown"` with their raw record.
 *
 * The first page is cached in the shared QueryStore.
 *
 * @example
 * const { operations, fetchNext } = useOperations({ address: "G..." })
 */
export function useOperations({
  address,
  transactionHash,
  limit = 10,
  order = "desc",
  cursor,
  maxRetries,
}: UseOperationsOptions = {}): UseOperationsReturn {
  const { network, networkConfig, wallet, queryStore } = useStellarContext()
  const resolvedAddress = address ?? wallet.address
  const scope = transactionHash ? "transaction" : "account"
  const scopeId = transactionHash || resolvedAddress

  const queryKeyArr = scopeId
    ? operationsKey(networkConfig.horizonUrl, network, scope, scopeId, limit, order, cursor)
    : (["operations", "disabled"] as const)
  const currentQueryKey = JSON.stringify(queryKeyArr)

  // A page navigation drops its response if a newer navigation or refetch
  // has started since.
  const requestRef = useRef(0)

  const [pageState, dispatch] = useReducer(paginationReducer, currentQueryKey, emptyState)

  if (pageState.queryKey !== currentQueryKey) {
    dispatch({ type: "RESET", queryKey: currentQueryKey })
  }

  const {
    data,
    loading: cacheLoading,
    error: rawError,
    refetch,
  } = useQuery<PageData>({
    queryKey: queryKeyArr,
    queryFn: async () => {
      const page = await fetchOperationsPage(networkConfig, {
        address: resolvedAddress,
        transactionHash,
        limit,
        order,
        cursor,
      })

      dispatch({
        type: "FETCH_SUCCESS",
        queryKey: currentQueryKey,
        operations: page.records,
        next: page.nextCursor,
        prev: page.prevCursor,
        hasNext: page.hasNext,
        hasPrev: page.hasPrev,
      })

      return { operations: page.records, hasNext: page.hasNext, hasPrev: page.hasPrev }
    },
    store: queryStore,
    enabled: Boolean(scopeId),
    maxRetries,
  })

  const navigate = useCallback(
    async (direction: "next" | "prev") => {
      const load = direction === "next" ? pageState.next : pageState.prev
      if (pageState.queryKey !== currentQueryKey || !load) return

      const fetchId = ++requestRef.current
      dispatch({ type: "FETCH_START", queryKey: currentQueryKey })
      try {
        const { page, records, hasNext, hasPrev } = await turnPage(load, direction, limit)
        if (fetchId !== requestRef.current) return
        dispatch({
          type: "FETCH_SUCCESS",
          queryKey: currentQueryKey,
          operations: records.map(normalizeOperation),
          next: () => page.next(),
          prev: () => page.prev(),
          hasNext,
          hasPrev,
          keepCurrentWhenEmpty: true,
        })
      } catch (err) {
        if (fetchId !== requestRef.current) return
        const stellarError = toStellarError(err)
        // null means the request was aborted on purpose: leave the page alone.
        if (!stellarError) return
        dispatch({ type: "FETCH_ERROR", queryKey: currentQueryKey, error: stellarError })
      }
    },
    [pageState, currentQueryKey, limit]
  )

  const fetchNext = useCallback(() => navigate("next"), [navigate])
  const fetchPrev = useCallback(() => navigate("prev"), [navigate])

  const refetchLatest = useCallback(() => {
    requestRef.current += 1
    dispatch({ type: "RESET", queryKey: currentQueryKey })
    refetch()
  }, [currentQueryKey, refetch])

  const error = pageState.error ?? (rawError ? toStellarError(rawError) : null)
  const loading = pageState.loading || cacheLoading
  const operations = pageState.operations ?? data?.operations ?? []

  return {
    operations,
    loading,
    error,
    isStale: error !== null && operations.length > 0,
    refetch: refetchLatest,
    fetchNext,
    fetchPrev,
    hasNext: pageState.hasNext ?? data?.hasNext ?? false,
    hasPrev: pageState.hasPrev ?? data?.hasPrev ?? false,
  }
}
