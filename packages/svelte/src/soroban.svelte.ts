import { untrack } from "svelte"
import {
  ANONYMOUS_SIMULATION_SOURCE,
  DEFAULT_BUFFER_SIZE,
  DEFAULT_POLL_INTERVAL,
  argsKey,
  createContractEventPoller,
  simulateContractCall,
  sorobanContractKey,
  toStellarError,
  type ContractEvent,
  type ContractSpecLike,
  type StellarError,
} from "use-stellar/core"
import { createQuery } from "./internal/createQuery.svelte.js"
import { read, type MaybeGetter } from "./internal/getter.js"
import { getStellarRuntime } from "./runtime.svelte.js"

export { ANONYMOUS_SIMULATION_SOURCE }

export interface UseSorobanContractOptions {
  /** The contract to call. The query waits while this or `method` is empty. */
  contractId: string | null | undefined
  method: string | null | undefined
  /** Native values, converted with `spec` when given. */
  args?: readonly unknown[] | null
  spec?: ContractSpecLike | null
  /** Defaults to {@link ANONYMOUS_SIMULATION_SOURCE}: a read needs no wallet. */
  sourceAccount?: string | null
  staleTime?: number
  /** Retries after a 429 or a server error. Defaults to 3; 0 disables. */
  maxRetries?: number
}

export interface UseSorobanContractReturn<T = unknown> {
  readonly data: T | null
  readonly loading: boolean
  readonly error: StellarError | null
  refetch: () => void
}

interface ResolvedCall {
  contractId: string
  method: string
  args: unknown[]
  spec?: ContractSpecLike
  sourceAccount: string
}

/**
 * Unwraps rune proxies for the SDK and the cache key. Only plain objects and
 * arrays can be proxies; class instances (an `xdr.ScVal`, a contract `Spec`)
 * are passed through, because a snapshot would clone them into plain objects
 * that the SDK no longer recognises.
 */
function plain<T>(value: T): T {
  if (value === null || typeof value !== "object") return value
  const prototype = Object.getPrototypeOf(value)
  if (Array.isArray(value) || prototype === Object.prototype || prototype === null) {
    return $state.snapshot(value) as T
  }
  return value
}

/**
 * Simulates a read-only Soroban contract call and decodes the result, cached
 * and deduplicated through the runtime's query store. Pass a function to make
 * the inputs reactive:
 *
 * ```ts
 * const balance = useSorobanContract(() => ({ contractId, method: "balance", args: [address] }))
 * ```
 *
 * Read the returned fields as `balance.data`; destructuring them loses reactivity.
 */
export function useSorobanContract<T = unknown>(
  options: MaybeGetter<UseSorobanContractOptions>
): UseSorobanContractReturn<T> {
  const runtime = getStellarRuntime()

  const call = $derived.by<ResolvedCall | null>(() => {
    const current = read(options)
    const contractId = current.contractId?.trim() ?? ""
    const method = current.method?.trim() ?? ""
    if (!contractId || !method) return null
    return {
      contractId,
      method,
      args: [...(current.args ?? [])].map(plain),
      spec: current.spec ?? undefined,
      sourceAccount: current.sourceAccount?.trim() || ANONYMOUS_SIMULATION_SOURCE,
    }
  })

  const query = createQuery<T>({
    store: runtime.queryStore,
    queryKey: () => {
      if (!call) return ["soroban", "disabled"]
      return sorobanContractKey(
        runtime.networkConfig.sorobanUrl,
        runtime.networkConfig.network,
        call.contractId,
        call.method,
        argsKey(call.args),
        call.sourceAccount,
        call.spec ? "spec" : "raw"
      )
    },
    queryFn: () => untrack(() => simulateContractCall<T>(runtime.networkConfig, call!)),
    enabled: () => call !== null,
    staleTime: () => read(options).staleTime,
    maxRetries: () => read(options).maxRetries,
  })

  return {
    get data() {
      return query.data
    },
    get loading() {
      return query.loading
    },
    get error() {
      return query.error ? toStellarError(query.error) : null
    },
    refetch: () => {
      void query.refetch()
    },
  }
}

export interface UseContractEventsOptions {
  contractIds: readonly string[]
  topics?: readonly (readonly string[])[]
  startLedger?: number
  /** Milliseconds between polls. Defaults to core's `DEFAULT_POLL_INTERVAL`. */
  interval?: number
  /** Most recent events kept. Defaults to core's `DEFAULT_BUFFER_SIZE`. */
  bufferSize?: number
  /** Defaults to `true`. */
  enabled?: boolean
}

export interface UseContractEventsReturn {
  readonly events: ContractEvent[]
  readonly latestLedger: number | null
  readonly loading: boolean
  readonly error: StellarError | null
  /** Empties the buffer; polling carries on from where it was. */
  clear: () => void
}

/**
 * Polls Soroban contract events. Polling starts when the component mounts
 * (never during server rendering), restarts when an input changes, and stops
 * when the component is destroyed.
 */
export function useContractEvents(
  options: MaybeGetter<UseContractEventsOptions>
): UseContractEventsReturn {
  const runtime = getStellarRuntime()
  let events = $state.raw<ContractEvent[]>([])
  let latestLedger = $state<number | null>(null)
  let loading = $state(false)
  let error = $state.raw<StellarError | null>(null)
  let clearActive: () => void = () => undefined

  $effect(() => {
    const current = read(options)
    const contractIds = [...current.contractIds]
    const topics = current.topics?.map(topic => [...topic])
    const enabled = current.enabled ?? true
    const sorobanUrl = runtime.networkConfig.sorobanUrl

    return untrack(() => {
      if (!enabled || contractIds.length === 0) {
        events = []
        latestLedger = null
        loading = false
        error = null
        return undefined
      }
      const poller = createContractEventPoller(
        { sorobanUrl },
        {
          contractIds,
          topics,
          startLedger: current.startLedger,
          interval: current.interval ?? DEFAULT_POLL_INTERVAL,
          bufferSize: current.bufferSize ?? DEFAULT_BUFFER_SIZE,
        }
      )
      const unsubscribe = poller.subscribe(snapshot => {
        events = snapshot.events
        latestLedger = snapshot.latestLedger
        loading = snapshot.loading
        error = snapshot.error
      })
      clearActive = () => poller.clear()
      poller.start()
      return () => {
        unsubscribe()
        poller.stop()
        clearActive = () => undefined
      }
    })
  })

  return {
    get events() {
      return events
    },
    get latestLedger() {
      return latestLedger
    },
    get loading() {
      return loading
    },
    get error() {
      return error
    },
    clear: () => clearActive(),
  }
}
