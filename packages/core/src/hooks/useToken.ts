import { useCallback, useMemo } from "react"
import { useStellarContext } from "../context/StellarProvider"
import { useQuery } from "../cache"
import { createStellarError, toStellarError } from "../errors"
import {
  readTokenBalance,
  readTokenMetadata,
  formatBalance,
  parseBalance,
  tokenBalanceKey,
  tokenMetadataKey,
  TOKEN_METADATA_STALE_TIME,
} from "../queries/token"
import { transfer as tokenTransfer, approve as tokenApprove } from "../actions/tokenTransfer"
import type {
  StellarError,
  UseTokenOptions,
  UseTokenReturn,
  TokenBalance,
  TokenMetadata,
} from "../types"

/**
 * Reads a SEP-41 token's balance and metadata (`name`, `symbol`, `decimals`)
 * and exposes `transfer` and `approve` write actions.
 *
 * The balance is returned both as a raw bigint (smallest unit) and as a
 * formatted decimal string derived from the token's decimals. No floating
 * point is used, so very large values stay exact.
 *
 * `name`, `symbol` and `decimals` are cached longer than the balance
 * (see {@link ../queries/token.TOKEN_METADATA_STALE_TIME}) since they change
 * rarely. A successful transfer invalidates the balance cache so the displayed
 * balance refreshes.
 *
 * @example
 * const { balance, metadata, transfer } = useToken({
 *   contractId: "CA...",
 * })
 */
export function useToken({
  contractId,
  address: addressOverride,
  staleTime,
}: UseTokenOptions): UseTokenReturn {
  const { network, networkConfig, wallet, queryStore } = useStellarContext()
  const address = addressOverride ?? wallet.address

  const balanceKey = address
    ? tokenBalanceKey(networkConfig.sorobanUrl, network, contractId, address)
    : (["token", "balance", "disabled"] as const)
  const metadataKey = tokenMetadataKey(networkConfig.sorobanUrl, network, contractId)

  const {
    data: rawBalance,
    loading: balanceLoading,
    error: balanceError,
    refetch: refetchBalance,
  } = useQuery<bigint>({
    queryKey: balanceKey,
    queryFn: () => readTokenBalance(networkConfig, { contractId, address: address! }),
    store: queryStore,
    staleTime,
    enabled: Boolean(address && contractId),
  })

  const {
    data: metadata,
    loading: metadataLoading,
    error: metadataError,
    refetch: refetchMetadata,
  } = useQuery<TokenMetadata>({
    queryKey: metadataKey,
    queryFn: () => readTokenMetadata(networkConfig, { contractId }),
    store: queryStore,
    staleTime: TOKEN_METADATA_STALE_TIME,
    enabled: Boolean(contractId),
  })

  const balance = useMemo<TokenBalance | null>(() => {
    if (rawBalance === null || !metadata) return null
    return { raw: rawBalance, formatted: formatBalance(rawBalance, metadata.decimals) }
  }, [rawBalance, metadata])

  const error = useMemo<StellarError | null>(() => {
    const metaErr = metadataError ? toStellarError(metadataError) : null
    const balErr = balanceError ? toStellarError(balanceError) : null
    return metaErr ?? balErr
  }, [metadataError, balanceError])

  const loading = balanceLoading || metadataLoading

  const refetch = useCallback(() => {
    refetchBalance()
    refetchMetadata()
  }, [refetchBalance, refetchMetadata])

  const transfer = useCallback(
    async (to: string, amount: string): Promise<{ hash: string }> => {
      if (!wallet.connected || !wallet.address) {
        throw createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected. Call connect() first.")
      }
      if (!metadata) {
        throw createStellarError(
          "VALIDATION_ERROR",
          "Token metadata not loaded yet. Wait for the token to load before transferring."
        )
      }
      const runtime = { network, networkConfig, wallet, queryStore }
      const raw = parseBalance(amount, metadata.decimals)
      return tokenTransfer(runtime, {
        contractId,
        from: wallet.address,
        to,
        amount: raw,
      })
    },
    [contractId, metadata, network, networkConfig, wallet, queryStore]
  )

  const approve = useCallback(
    async (spender: string, amount: string): Promise<{ hash: string }> => {
      if (!wallet.connected || !wallet.address) {
        throw createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected. Call connect() first.")
      }
      if (!metadata) {
        throw createStellarError(
          "VALIDATION_ERROR",
          "Token metadata not loaded yet. Wait for the token to load before approving."
        )
      }
      const runtime = { network, networkConfig, wallet, queryStore }
      const raw = parseBalance(amount, metadata.decimals)
      return tokenApprove(runtime, {
        contractId,
        from: wallet.address,
        spender,
        amount: raw,
      })
    },
    [contractId, metadata, network, networkConfig, wallet, queryStore]
  )

  return {
    balance,
    metadata,
    loading,
    error,
    refetch,
    transfer,
    approve,
  }
}
