/**
 * A tiny rune-based query helper: one request at a time, the newest call wins,
 * and an in-flight request is aborted when a newer one or a reset starts.
 *
 * The demo uses the core fetchers directly (`fetchAccount`,
 * `fetchPaymentsPage`), so all it needs is loading/error/data state.
 */
import { toStellarError, type StellarError } from "use-stellar/core"

export interface Query<T> {
  readonly data: T | null
  readonly loading: boolean
  readonly error: StellarError | null
  load: () => Promise<void>
  reset: () => void
}

export function createQuery<T>(run: (signal: AbortSignal) => Promise<T>): Query<T> {
  let data = $state<T | null>(null)
  let loading = $state(false)
  let error = $state<StellarError | null>(null)

  let controller: AbortController | null = null
  let current = 0

  async function load(): Promise<void> {
    const id = ++current
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    loading = true
    error = null
    try {
      const result = await run(signal)
      if (id !== current) return
      data = result
    } catch (cause) {
      if (id !== current) return
      data = null
      error = toStellarError(cause)
    } finally {
      if (id === current) loading = false
    }
  }

  function reset(): void {
    current += 1
    controller?.abort()
    controller = null
    data = null
    loading = false
    error = null
  }

  return {
    get data() {
      return data
    },
    get loading() {
      return loading
    },
    get error() {
      return error
    },
    load,
    reset,
  }
}
