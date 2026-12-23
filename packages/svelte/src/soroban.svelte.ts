import {
  simulateContractCall,
  fetchContractEvents,
  type SorobanContractCallOptions,
  type SorobanContractEventsOptions,
  type ContractEvent,
} from "use-stellar/core"

/**
 * Standard Stellar zero-account public key used as the source account
 * for read-only Soroban simulations when no wallet is connected.
 */
export const ANONYMOUS_SIMULATION_SOURCE =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF" as const

export interface UseSorobanContractOptions<TResult = unknown>
  extends Omit<SorobanContractCallOptions, "sourceAccount"> {
  /** Optional source account; defaults to ANONYMOUS_SIMULATION_SOURCE */
  sourceAccount?: string
  /** Set to false to pause automatic execution */
  enabled?: boolean
  /** Optional custom decoder/transformer for the simulated result */
  select?: (raw: unknown) => TResult
}

export interface UseSorobanContractReturn<TResult = unknown> {
  readonly data: TResult | undefined
  readonly error: Error | null
  readonly isLoading: boolean
  readonly status: "idle" | "loading" | "success" | "error"
  refetch: () => Promise<void>
}

/**
 * Svelte 5 rune for simulating read-only Soroban smart contract calls
 * and decoding the returned ScVal result.
 */
export function useSorobanContract<TResult = unknown>(
  getOptions: () => UseSorobanContractOptions<TResult>,
): UseSorobanContractReturn<TResult> {
  let data = $state<TResult | undefined>(undefined)
  let error = $state<Error | null>(null)
  let isLoading = $state(false)
  let status = $state<"idle" | "loading" | "success" | "error">("idle")

  async function execute(signal?: AbortSignal): Promise<void> {
    const opts = getOptions()
    if (opts.enabled === false) return

    isLoading = true
    status = "loading"
    error = null

    try {
      const raw = await simulateContractCall({
        ...opts,
        sourceAccount: opts.sourceAccount ?? ANONYMOUS_SIMULATION_SOURCE,
      })

      if (signal?.aborted) return

      data = opts.select ? opts.select(raw) : (raw as TResult)
      status = "success"
    } catch (err) {
      if (signal?.aborted) return
      error = err instanceof Error ? err : new Error(String(err))
      status = "error"
    } finally {
      if (!signal?.aborted) {
        isLoading = false
      }
    }
  }

  $effect(() => {
    const opts = getOptions()
    if (opts.enabled === false) return

    const controller = new AbortController()
    void execute(controller.signal)

    return () => {
      controller.abort()
    }
  })

  return {
    get data() {
      return data
    },
    get error() {
      return error
    },
    get isLoading() {
      return isLoading
    },
    get status() {
      return status
    },
    refetch: () => execute(),
  }
}

export interface UseContractEventsOptions extends SorobanContractEventsOptions {
  /** Polling interval in milliseconds (defaults to 5000ms) */
  pollInterval?: number
  /** Set to false to disable polling */
  enabled?: boolean
}

export interface UseContractEventsReturn {
  readonly events: ContractEvent[]
  readonly error: Error | null
  readonly isLoading: boolean
  readonly latestLedger: number | undefined
  refetch: () => Promise<void>
}

/**
 * Svelte 5 rune for polling Soroban contract events.
 * Automatically stops polling and aborts in-flight requests on teardown.
 */
export function useContractEvents(
  getOptions: () => UseContractEventsOptions,
): UseContractEventsReturn {
  let events = $state<ContractEvent[]>([])
  let error = $state<Error | null>(null)
  let isLoading = $state(false)
  let latestLedger = $state<number | undefined>(undefined)

  async function poll(signal?: AbortSignal): Promise<void> {
    const opts = getOptions()
    if (opts.enabled === false) return

    isLoading = true
    error = null

    try {
      const result = await fetchContractEvents({
        ...opts,
        startLedger: latestLedger ?? opts.startLedger,
      })

      if (signal?.aborted) return

      if (Array.isArray(result)) {
        events = result
      } else {
        events = result.events ?? []
        if (result.latestLedger !== undefined) {
          latestLedger = result.latestLedger
        }
      }
    } catch (err) {
      if (signal?.aborted) return
      error = err instanceof Error ? err : new Error(String(err))
    } finally {
      if (!signal?.aborted) {
        isLoading = false
      }
    }
  }

  $effect(() => {
    const opts = getOptions()
    if (opts.enabled === false) return

    const controller = new AbortController()
    const intervalMs = opts.pollInterval ?? 5_000

    void poll(controller.signal)

    const timerId = setInterval(() => {
      void poll(controller.signal)
    }, intervalMs)

    return () => {
      controller.abort()
      clearInterval(timerId)
    }
  })

  return {
    get events() {
      return events
    },
    get error() {
      return error
    },
    get isLoading() {
      return isLoading
    },
    get latestLedger() {
      return latestLedger
    },
    refetch: () => poll(),
  }
}
