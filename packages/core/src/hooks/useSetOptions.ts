import { useCallback, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { toStellarError } from "../errors"
import { isSetOptionsSubmissionFailure, setOptions } from "../actions/setOptions"
import type {
  SetOptionsOptions,
  StellarError,
  TransactionResult,
  UseSetOptionsReturn,
} from "../types"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"

/**
 * Changes the connected account's signers, thresholds, master weight and home
 * domain with a `setOptions` transaction.
 *
 * A change that would leave the account unable to reach its high threshold
 * is refused before the wallet opens, because such an account can never
 * change its signers again. Pass `allowLockout: true` only if you mean it.
 *
 * A thin React adapter over the framework-neutral {@link setOptions} action;
 * it owns only the component state. `setOptions` resolves `null` on failure
 * and sets `error`.
 *
 * @example
 * const { setOptions } = useSetOptions()
 * await setOptions({ signers: [{ key: "G...", weight: 1 }], thresholds: { medium: 2 } })
 */
export function useSetOptions(): UseSetOptionsReturn {
  const context = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<TransactionResult | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()

  const run = useCallback(
    async (options: SetOptionsOptions): Promise<TransactionResult | null> => {
      setLoading(true)
      setError(null)
      setResult(null)
      const { onPhase, end } = begin()
      try {
        const outcome = await setOptions({ ...context, onPhase }, options)
        setResult(outcome)
        return outcome
      } catch (err) {
        const stellarError = toStellarError(err)
        if (isSetOptionsSubmissionFailure(err)) {
          setResult({ hash: (err as StellarError).hash ?? "", status: "failed" })
        } else if (stellarError?.code === "TX_TIMEOUT" && stellarError.hash) {
          // A 504: the outcome is unknown, so record the hash to poll with useTransaction.
          setResult({ hash: stellarError.hash, status: "pending" })
        }
        setError(stellarError)
        return null
      } finally {
        setLoading(false)
        end()
      }
    },
    [context, begin]
  )

  const reset = useCallback(() => {
    setError(null)
    setResult(null)
    setLoading(false)
    resetPhase()
  }, [resetPhase])

  return { setOptions: run, loading, phase, error, result, reset }
}
