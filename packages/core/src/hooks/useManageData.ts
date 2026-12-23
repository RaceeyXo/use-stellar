import { useState, useCallback } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { manageData } from "../actions/manageData"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"
import { toStellarError, type StellarError } from "../errors"
import type {
  FeeOptions,
  ManageDataOptions,
  TransactionResult,
  UseManageDataReturn,
} from "../types"

/**
 * Writes and removes data entries (small key/value pairs) on the connected
 * account. Read them back with `useAccount().account.data`.
 *
 * @returns `{ setData, removeData, loading, phase, error, result, reset }`
 *
 * @example
 * const { setData, removeData } = useManageData()
 * await setData("config.memo_required", "1")
 * await removeData("config.memo_required")
 */
export function useManageData(): UseManageDataReturn {
  const { network, networkConfig, wallet, queryStore, transactionTimeout } = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<TransactionResult | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()

  const run = useCallback(
    async (options: ManageDataOptions): Promise<TransactionResult> => {
      setLoading(true)
      setError(null)
      setResult(null)
      const { onPhase, end } = begin()
      try {
        const outcome = await manageData(
          { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase },
          options
        )
        setResult(outcome)
        return outcome
      } catch (caught) {
        const stellarError = toStellarError(caught)
        setError(stellarError)
        if (stellarError?.code === "TX_TIMEOUT") {
          setResult({ hash: stellarError.hash ?? "", status: "pending" })
        }
        throw stellarError ?? caught
      } finally {
        setLoading(false)
        end()
      }
    },
    [network, networkConfig, wallet, queryStore, transactionTimeout, begin]
  )

  const setData = useCallback(
    (name: string, value: string, fee?: FeeOptions) => run({ ...fee, name, value }),
    [run]
  )
  const removeData = useCallback(
    (name: string, fee?: FeeOptions) => run({ ...fee, name, value: null }),
    [run]
  )

  const reset = useCallback(() => {
    setLoading(false)
    setError(null)
    setResult(null)
    resetPhase()
  }, [resetPhase])

  return { setData, removeData, loading, phase, error, result, reset }
}
