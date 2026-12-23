import { useCallback, useState } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { toStellarError } from "../errors"
import { claimClaimableBalance, isClaimSubmissionFailure } from "../actions/claimClaimableBalance"
import type {
  ClaimClaimableBalanceOptions,
  StellarError,
  TransactionResult,
  UseClaimClaimableBalanceReturn,
} from "../types"
import { useSubmissionPhase } from "./internal/useSubmissionPhase"

/**
 * Claims one claimable balance, or up to 100 in one transaction, for the
 * connected account.
 *
 * A balance of an issued asset the account does not trust is refused with
 * `NO_TRUSTLINE` before the wallet opens. After success, the account and its
 * claimable balances are refetched by every mounted hook.
 *
 * A thin React adapter over the framework-neutral
 * {@link claimClaimableBalance} action; it owns only the component state.
 * `claim` resolves `null` on failure and sets `error`.
 *
 * @example
 * const { balances } = useClaimableBalance()
 * const { claim } = useClaimClaimableBalance()
 * await claim({ balanceId: balances.map(balance => balance.id) })
 */
export function useClaimClaimableBalance(): UseClaimClaimableBalanceReturn {
  const context = useStellarContext()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<StellarError | null>(null)
  const [result, setResult] = useState<TransactionResult | null>(null)
  const { phase, begin, resetPhase } = useSubmissionPhase()

  const run = useCallback(
    async (options: ClaimClaimableBalanceOptions): Promise<TransactionResult | null> => {
      setLoading(true)
      setError(null)
      setResult(null)
      const { onPhase, end } = begin()
      try {
        const outcome = await claimClaimableBalance({ ...context, onPhase }, options)
        setResult(outcome)
        return outcome
      } catch (err) {
        const stellarError = toStellarError(err)
        if (isClaimSubmissionFailure(err)) {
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

  return { claim: run, loading, phase, error, result, reset }
}
