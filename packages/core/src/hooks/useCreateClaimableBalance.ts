import { useState, useCallback } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { isBrowser } from "../utils"
import { createClaimableBalance as createClaimableBalanceAction } from "../actions/createClaimableBalance"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"
import { toStellarError, type StellarError } from "../errors"
import type {
  CreateClaimableBalanceOptions,
  CreateClaimableBalanceResult,
  TransactionResult,
  UseCreateClaimableBalanceReturn,
} from "../types"

/**
 * Sends funds into a claimable balance that each claimant can claim later,
 * even without an account or a trustline today.
 *
 * @example
 * const { createClaimableBalance } = useCreateClaimableBalance()
 * const { balanceId } = await createClaimableBalance({
 *   asset: "XLM",
 *   amount: "10",
 *   claimants: [{ destination: "G..." }],
 * })
 */
export function useCreateClaimableBalance(): UseCreateClaimableBalanceReturn {
  const { network, networkConfig, wallet, queryStore, transactionTimeout } = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<CreateClaimableBalanceResult | TransactionResult | null>(
    null
  )
  const { phase, begin, resetPhase } = useSubmissionPhase()

  const createClaimableBalance = useCallback(
    async (options: CreateClaimableBalanceOptions) => {
      if (!isBrowser()) return Promise.reject(new Error("SSR not supported"))
      setLoading(true)
      setError(null)
      setResult(null)
      const { onPhase, end } = begin()
      try {
        const outcome = await createClaimableBalanceAction(
          { network, networkConfig, wallet, queryStore, transactionTimeout, onPhase },
          options
        )
        setResult(outcome)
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
    resetPhase()
  }, [resetPhase])

  return { createClaimableBalance, loading, error, result, phase, reset }
}
