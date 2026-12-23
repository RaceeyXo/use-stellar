import {
  sendPayment,
  addTrustline,
  pathPayment,
  type SendPaymentParams,
  type AddTrustlineParams,
  type PathPaymentParams,
  type TransactionResult,
  type StellarNetwork,
  type WalletAdapter,
} from "use-stellar/core"

export type ActionStatus = "idle" | "submitting" | "pending" | "success" | "error"

export interface ActionError {
  code: string
  message: string
  cause?: unknown
}

export interface ActionRuntimeContext {
  network?: StellarNetwork
  horizonUrl?: string
  wallet?: WalletAdapter | null
  transactionTimeout?: number
  invalidateAccountQueries?: () => void | Promise<void>
}

export interface UseActionReturn<TParams, TResult = TransactionResult> {
  readonly status: ActionStatus
  readonly data: TResult | null
  readonly error: ActionError | null
  readonly isPending: boolean
  readonly isSubmitting: boolean
  execute: (params: TParams) => Promise<TResult | null>
  reset: () => void
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false
}

function normalizeError(err: unknown): ActionError {
  if (err && typeof err === "object" && "code" in err) {
    const typed = err as { code: unknown; message?: unknown }
    return {
      code: String(typed.code),
      message: String(typed.message ?? "Transaction failed"),
      cause: err,
    }
  }
  if (err instanceof Error) {
    return { code: "SUBMISSION_FAILED", message: err.message, cause: err }
  }
  return { code: "SUBMISSION_FAILED", message: String(err), cause: err }
}

/**
 * Shared action runtime builder for all Svelte transaction write runes.
 * Handles operation-id staleness protection, offline detection,
 * transactionTimeout, TX_TIMEOUT -> pending transitions, reset(), and
 * account query invalidation on success.
 */
function createTransactionAction<TParams, TResult = TransactionResult>(
  getContext: () => ActionRuntimeContext,
  runner: (
    params: TParams,
    runtime: Required<Pick<ActionRuntimeContext, "network" | "transactionTimeout">> &
      ActionRuntimeContext,
  ) => Promise<TResult>,
): UseActionReturn<TParams, TResult> {
  let status = $state<ActionStatus>("idle")
  let data = $state<TResult | null>(null)
  let error = $state<ActionError | null>(null)
  let latestOpId = 0

  function reset(): void {
    latestOpId += 1
    status = "idle"
    data = null
    error = null
  }

  async function execute(params: TParams): Promise<TResult | null> {
    const opId = ++latestOpId

    if (isOffline()) {
      status = "error"
      data = null
      error = {
        code: "NETWORK_OFFLINE",
        message: "Cannot submit transaction while offline.",
      }
      return null
    }

    const ctx = getContext()
    const runtime = {
      ...ctx,
      network: ctx.network ?? ("testnet" as StellarNetwork),
      transactionTimeout: ctx.transactionTimeout ?? 30,
    }

    status = "submitting"
    data = null
    error = null

    try {
      const result = await runner(params, runtime)
      if (opId !== latestOpId) return null

      data = result
      status = "success"
      await ctx.invalidateAccountQueries?.()
      return result
    } catch (err) {
      if (opId !== latestOpId) return null

      const normalized = normalizeError(err)
      error = normalized

      if (normalized.code === "TX_TIMEOUT") {
        status = "pending"
      } else {
        status = "error"
      }

      return null
    }
  }

  return {
    get status() {
      return status
    },
    get data() {
      return data
    },
    get error() {
      return error
    },
    get isSubmitting() {
      return status === "submitting"
    },
    get isPending() {
      return status === "pending"
    },
    execute,
    reset,
  }
}

export function useSendPayment(
  getContext: () => ActionRuntimeContext,
): UseActionReturn<SendPaymentParams> {
  return createTransactionAction(getContext, (params, runtime) =>
    sendPayment({
      ...params,
      network: runtime.network,
      horizonUrl: runtime.horizonUrl,
      wallet: runtime.wallet,
      timeout: runtime.transactionTimeout,
    }),
  )
}

export function useAddTrustline(
  getContext: () => ActionRuntimeContext,
): UseActionReturn<AddTrustlineParams> {
  return createTransactionAction(getContext, (params, runtime) =>
    addTrustline({
      ...params,
      network: runtime.network,
      horizonUrl: runtime.horizonUrl,
      wallet: runtime.wallet,
      timeout: runtime.transactionTimeout,
    }),
  )
}

export function usePathPayment(
  getContext: () => ActionRuntimeContext,
): UseActionReturn<PathPaymentParams> {
  return createTransactionAction(getContext, (params, runtime) =>
    pathPayment({
      ...params,
      network: runtime.network,
      horizonUrl: runtime.horizonUrl,
      wallet: runtime.wallet,
      timeout: runtime.transactionTimeout,
    }),
  )
}
