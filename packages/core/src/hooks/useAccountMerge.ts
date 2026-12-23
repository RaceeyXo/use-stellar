import { useState, useCallback } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { isBrowser } from "../utils"
import { accountMerge } from "../actions/accountMerge"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"
import { toStellarError, type StellarError } from "../errors"
import type {
  AccountMergeOptions,
  AccountMergeResult,
  TransactionResult,
  UseAccountMergeReturn,
} from "../types"

/**
 * Closes the connected account and sends its remaining XLM to another
 * account. This cannot be undone.
 *
 * After a successful merge `closedAccount` holds the closed address. The
 * wallet stays connected: tell the user, then call `disconnect()` from
 * `useWallet` when they are ready.
 *
 * @example
 * const { merge, closedAccount } = useAccountMerge()
 * await merge({ destination: "G..." })
 */
export function useAccountMerge(): UseAccountMergeReturn {
  const { network, networkConfig, wallet, queryStore, transactionTimeout } = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<AccountMergeResult | TransactionResult | null>(null)
  const [closedAccount, setClosedAccount] = useState<string | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()

  const merge = useCallback(
    async (options: AccountMergeOptions) => {
      if (!isBrowser()) return Promise.reject(new Error("SSR not supported"))
      setLoading(true)
      setError(null)
      setResult(null)
      const { onPhase, end } = begin()
      try {
        const outcome = await accountMerge(
          { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase },
          options
        )
        setResult(outcome)
        if (outcome.closedAccount) setClosedAccount(outcome.closedAccount)
        return outcome
      } catch (caught) {
        const stellarError = toStellarError(caught)
        setError(stellarError)
        if (stellarError?.code === "TX_TIMEOUT")
          setResult({ hash: stellarError.hash ?? "", status: "pending" })
        throw stellarError ?? caught
      } finally {
        setLoading(false)
        end()
      }
    },
    [network, networkConfig, wallet, queryStore, transactionTimeout, begin]
  )

  const reset = useCallback(() => {
    setLoading(false)
    setError(null)
    setResult(null)
    setClosedAccount(null)
    resetPhase()
  }, [resetPhase])

  return { merge, loading, error, result, closedAccount, phase, reset }
}
