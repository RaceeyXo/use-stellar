import {
  AddTrustlineAbortedError,
  SendPaymentAbortedError,
  addTrustline as runAddTrustline,
  isAddTrustlinePreflightError,
  isPathPaymentPreflightError,
  isPreflightError,
  offlineError,
  onlineManager,
  pathPayment as runPathPayment,
  sendPayment,
  toStellarError,
  type AddTrustlineOptions,
  type PathPaymentOptions,
  type SendPaymentOptions,
  type SendPaymentResult,
  type StellarError,
  type TransactionResult,
} from "use-stellar/core"
import { actionRuntime, getStellarRuntime, type StellarRuntime } from "./runtime.svelte.js"

interface WriteState<R> {
  readonly loading: boolean
  readonly error: StellarError | null
  /**
   * The last outcome. A `TX_TIMEOUT` leaves `{ status: "pending", hash }` to
   * poll; a rejected submission leaves `{ status: "failed", hash }`.
   */
  readonly result: R | null
  /** Clears state and ignores the outcome of any call still in flight. */
  reset: () => void
}

interface WriteSpec<O, R> {
  run: (runtime: StellarRuntime, options: O) => Promise<R>
  /** The user cancelled before signing: resolve with this result, set no error. */
  aborted?: (caught: unknown) => R | null
  /** Rejected before anything was built or sent: state is left as it was. */
  isPreflight: (caught: unknown) => boolean
  /** Whether a timeout or a rejected submission is projected onto `result`. */
  projectFailures: boolean
}

/**
 * The state handling every write API shares, copied from the Vue adapter: an
 * operation id so a stale call never overwrites a newer one, `reset()`, the
 * offline check, and no state change after the component is destroyed.
 */
function createWriteAction<O, R extends { hash: string; status: string }>(
  spec: WriteSpec<O, R>
): WriteState<R> & { submit: (options: O) => Promise<R> } {
  const runtime = getStellarRuntime()
  let loading = $state(false)
  let error = $state.raw<StellarError | null>(null)
  let result = $state.raw<R | null>(null)
  let operationId = 0
  const isCurrent = (id: number) => id === operationId

  // Destroying the component makes every call in flight stale.
  $effect(() => () => {
    operationId += 1
  })

  async function submit(options: O): Promise<R> {
    const id = ++operationId
    const previousError = error
    const previousResult = result
    loading = true
    error = null
    result = null
    try {
      // Inside the try, so offline lands on `error` like any other failure.
      if (!onlineManager.isOnline()) throw offlineError()
      // The runtime is read now, not when the component mounted: a network
      // switch or a new wallet applies to the next call.
      const outcome = await spec.run(runtime, options)
      if (isCurrent(id)) result = outcome
      return outcome
    } catch (caught) {
      const abortedResult = spec.aborted?.(caught)
      if (abortedResult) return abortedResult
      if (spec.isPreflight(caught)) {
        if (isCurrent(id)) {
          error = previousError
          result = previousResult
        }
        throw caught
      }
      const failure = toStellarError(caught) ?? (caught as StellarError)
      if (isCurrent(id)) {
        if (spec.projectFailures && failure.code === "TX_TIMEOUT") {
          result = { hash: failure.hash ?? "", status: "pending" } as R
        } else if (
          spec.projectFailures &&
          (failure as StellarError & { isSubmissionFailure?: boolean }).isSubmissionFailure
        ) {
          result = { hash: failure.hash ?? "", status: "failed" } as R
        }
        error = failure
      }
      throw failure
    } finally {
      if (isCurrent(id)) loading = false
    }
  }

  return {
    get loading() {
      return loading
    },
    get error() {
      return error
    },
    get result() {
      return result
    },
    reset() {
      operationId += 1
      loading = false
      error = null
      result = null
    },
    submit,
  }
}

function withSubmit<K extends string, O, R>(
  state: WriteState<R> & { submit: (options: O) => Promise<R> },
  name: K
): WriteState<R> & Record<K, (options: O) => Promise<R>> {
  const { submit } = state
  return Object.defineProperties({} as WriteState<R> & Record<K, (options: O) => Promise<R>>, {
    loading: { get: () => state.loading, enumerable: true },
    error: { get: () => state.error, enumerable: true },
    result: { get: () => state.result, enumerable: true },
    reset: { value: state.reset, enumerable: true },
    [name]: { value: submit, enumerable: true },
  })
}

export type UseSendPaymentReturn = WriteState<SendPaymentResult> & {
  send: (options: SendPaymentOptions) => Promise<SendPaymentResult & { error?: string }>
}

/**
 * Sends a payment and invalidates both accounts' cached data on success.
 * Call during component initialisation; read fields as `payment.loading`.
 */
export function useSendPayment(): UseSendPaymentReturn {
  const state = createWriteAction<SendPaymentOptions, SendPaymentResult & { error?: string }>({
    run: (runtime, options) => sendPayment(actionRuntime(runtime), options),
    aborted: caught =>
      caught instanceof SendPaymentAbortedError
        ? { hash: "", status: "failed", error: caught.message }
        : null,
    isPreflight: isPreflightError,
    projectFailures: true,
  })
  return withSubmit(state, "send")
}

export type UseAddTrustlineReturn = WriteState<TransactionResult> & {
  addTrustline: (options: AddTrustlineOptions) => Promise<TransactionResult>
}

/** Adds an issued-asset trustline and invalidates the account's cached data on success. */
export function useAddTrustline(): UseAddTrustlineReturn {
  const state = createWriteAction<AddTrustlineOptions, TransactionResult>({
    run: (runtime, options) => runAddTrustline(actionRuntime(runtime), options),
    aborted: caught =>
      caught instanceof AddTrustlineAbortedError ? { hash: "", status: "failed" } : null,
    isPreflight: isAddTrustlinePreflightError,
    projectFailures: true,
  })
  return withSubmit(state, "addTrustline")
}

export type UsePathPaymentReturn = WriteState<TransactionResult> & {
  pathPayment: (options: PathPaymentOptions) => Promise<TransactionResult>
}

/** Submits a slippage-bounded path payment and invalidates both accounts on success. */
export function usePathPayment(): UsePathPaymentReturn {
  const state = createWriteAction<PathPaymentOptions, TransactionResult>({
    run: (runtime, options) => runPathPayment(actionRuntime(runtime), options),
    isPreflight: isPathPaymentPreflightError,
    projectFailures: false,
  })
  return withSubmit(state, "pathPayment")
}
