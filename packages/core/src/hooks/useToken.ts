import { useCallback, useMemo } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { useQuery } from "../cache"
import { tokenBalanceKey, tokenMetadataKey } from "../cache/keys"
import { createStellarError, toStellarError } from "../errors"
import { isValidContractId } from "../queries/soroban"
import {
  formatTokenAmount,
  parseTokenAmount,
  readTokenAllowance,
  readTokenBalance,
  readTokenMetadata,
  TOKEN_METADATA_STALE_TIME,
} from "../queries/token"
import { approveToken, transferToken } from "../actions/tokenTransfer"
import type {
  StellarError,
  TokenBalance,
  TokenMetadata,
  UseTokenOptions,
  UseTokenReturn,
} from "../types"

/**
 * Reads a SEP-41 token's balance and its name, symbol and decimals, and
 * provides `transfer`, `approve` and `allowance`.
 *
 * The balance is given raw, as a bigint in the token's smallest unit, and
 * formatted with the token's decimals. No floating point is used, so very
 * large values stay exact. Name, symbol and decimals are cached for ten
 * minutes, longer than the balance. A transfer refreshes the balances of the
 * sender and the recipient.
 *
 * A contract that is not a SEP-41 token gives a `SIMULATION_FAILED` error that
 * says so.
 *
 * @example
 * const { balance, metadata, transfer } = useToken({ contractId: "CDLZ..." })
 * // balance?.formatted === "12.5000000", metadata?.symbol === "native"
 * await transfer("GBBD...", "1.5")
 */
export function useToken({
  contractId,
  address: addressOverride,
  staleTime,
  enabled = true,
}: UseTokenOptions): UseTokenReturn {
  const { network, networkConfig, wallet, queryStore } = useStellarContext()
  const address = addressOverride ?? wallet.address ?? null
  const validId = isValidContractId(contractId)

  const metadataQuery = useQuery<TokenMetadata>({
    queryKey: validId
      ? tokenMetadataKey(networkConfig.sorobanUrl, network, contractId)
      : (["token", "metadata", "disabled"] as const),
    queryFn: () => readTokenMetadata(networkConfig, { contractId }),
    store: queryStore,
    staleTime: TOKEN_METADATA_STALE_TIME,
    enabled: enabled && validId,
  })

  const balanceQuery = useQuery<bigint>({
    queryKey:
      validId && address
        ? tokenBalanceKey(networkConfig.sorobanUrl, network, contractId, address)
        : (["token", "balance", "disabled"] as const),
    queryFn: () => readTokenBalance(networkConfig, { contractId, address: address! }),
    store: queryStore,
    staleTime,
    enabled: enabled && validId && address !== null,
  })

  const metadata = metadataQuery.data
  const rawBalance = balanceQuery.data

  const balance = useMemo<TokenBalance | null>(
    () =>
      rawBalance === null || !metadata
        ? null
        : { raw: rawBalance, formatted: formatTokenAmount(rawBalance, metadata.decimals) },
    [rawBalance, metadata]
  )

  const error = useMemo<StellarError | null>(() => {
    if (contractId && !validId) {
      return createStellarError(
        "VALIDATION_ERROR",
        `Invalid contract ID "${contractId}". Must be a C-prefixed 56-character Stellar address.`
      )
    }
    const raw = metadataQuery.error ?? balanceQuery.error
    return raw ? toStellarError(raw) : null
  }, [contractId, validId, metadataQuery.error, balanceQuery.error])

  const { refetch: refetchMetadata } = metadataQuery
  const { refetch: refetchBalance } = balanceQuery
  const refetch = useCallback(() => {
    refetchMetadata()
    refetchBalance()
  }, [refetchMetadata, refetchBalance])

  const requireDecimals = useCallback((): number => {
    if (!metadata) {
      throw createStellarError(
        "VALIDATION_ERROR",
        "The token's decimals have not loaded yet. Wait until metadata is set."
      )
    }
    return metadata.decimals
  }, [metadata])

  const transfer = useCallback(
    async (to: string, amount: string) => {
      const raw = parseTokenAmount(amount, requireDecimals())
      return transferToken(
        { network, networkConfig, wallet, queryStore },
        { contractId, to, amount: raw }
      )
    },
    [requireDecimals, network, networkConfig, wallet, queryStore, contractId]
  )

  const approve = useCallback(
    async (spender: string, amount: string, options?: { expirationLedger?: number }) => {
      const raw = parseTokenAmount(amount, requireDecimals())
      return approveToken(
        { network, networkConfig, wallet, queryStore },
        { contractId, spender, amount: raw, expirationLedger: options?.expirationLedger }
      )
    },
    [requireDecimals, network, networkConfig, wallet, queryStore, contractId]
  )

  const allowance = useCallback(
    async (spender: string, owner?: string): Promise<TokenBalance> => {
      const decimals = requireDecimals()
      const from = owner ?? wallet.address
      if (!from) {
        throw createStellarError(
          "WALLET_NOT_CONNECTED",
          "Pass an owner, or connect a wallet to read its allowance."
        )
      }
      const raw = await readTokenAllowance(networkConfig, { contractId, owner: from, spender })
      return { raw, formatted: formatTokenAmount(raw, decimals) }
    },
    [requireDecimals, wallet.address, networkConfig, contractId]
  )

  return {
    balance,
    metadata,
    loading: metadataQuery.loading || balanceQuery.loading,
    error,
    refetch,
    transfer,
    approve,
    allowance,
  }
}
