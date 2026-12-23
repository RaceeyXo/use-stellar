import {
  Contract,
  TransactionBuilder,
  Account,
  Address,
  BASE_FEE,
  xdr,
  SorobanRpc,
} from "@stellar/stellar-sdk"
import {
  getHorizonServer,
  canSignTransactions,
  DEFAULT_TRANSACTION_TIMEOUT,
} from "../utils"
import { getWalletAdapter } from "../wallets"
import { createStellarError } from "../errors"
import { tokenBalanceKey } from "../queries/token"
import type {
  NetworkConfig,
  StellarNetwork,
  WalletState,
} from "../types"

/** The narrow view of the runtime {@link transfer} and {@link approve} need. */
export interface TokenTransferRuntime {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  queryStore: { invalidate: (key: readonly unknown[]) => void }
  /** Seconds the built transaction stays valid. Defaults to 30. */
  transactionTimeout?: number
}

export interface TokenTransferOptions {
  contractId: string
  from: string
  to: string
  /** Amount in the token's smallest unit (raw bigint). */
  amount: bigint
}

export interface TokenApproveOptions {
  contractId: string
  from: string
  spender: string
  /** Amount in the token's smallest unit (raw bigint). */
  amount: bigint
}

function markPreflight<E extends object>(error: E): E {
  return Object.assign(error, { isPreflightError: true as const })
}

export function isTokenPreflightError(error: unknown): boolean {
  return Boolean(
    error && typeof error === "object" && (error as { isPreflightError?: boolean }).isPreflightError
  )
}

/**
 * Builds, simulates, signs, and submits a SEP-41 `transfer` or `approve`
 * invocation, then polls for the outcome and invalidates the caller's balance
 * cache so the balance refreshes after a successful transfer.
 *
 * Framework-neutral extraction of the token write path. Mirrors
 * {@link ../actions/sendPayment.sendPayment} and
 * {@link ../hooks/useSorobanWrite.useSorobanWrite}: validation, simulation,
 * resource-fee assembly, wallet signing, submission, polling, and cache
 * invalidation on success only.
 *
 * @throws {StellarError} always on any non-success path.
 */
export async function transfer(
  runtime: TokenTransferRuntime,
  options: TokenTransferOptions
): Promise<{ hash: string }> {
  return submitTokenCall(runtime, {
    contractId: options.contractId,
    method: "transfer",
    scArgs: [
      toAddressScVal(options.from),
      toAddressScVal(options.to),
      toAmountScVal(options.amount),
    ],
    invalidateAddress: options.from,
  })
}

/**
 * Builds, simulates, signs, and submits a SEP-41 `approve` invocation, then
 * polls for the outcome and invalidates the caller's balance cache.
 *
 * @throws {StellarError} always on any non-success path.
 */
export async function approve(
  runtime: TokenTransferRuntime,
  options: TokenApproveOptions
): Promise<{ hash: string }> {
  return submitTokenCall(runtime, {
    contractId: options.contractId,
    method: "approve",
    scArgs: [
      toAddressScVal(options.from),
      toAddressScVal(options.spender),
      toAmountScVal(options.amount),
    ],
    invalidateAddress: options.from,
  })
}

async function submitTokenCall(
  runtime: TokenTransferRuntime,
  options: {
    contractId: string
    method: "transfer" | "approve"
    scArgs: xdr.ScVal[]
    invalidateAddress: string
  }
): Promise<{ hash: string }> {
  const { network, networkConfig, wallet, queryStore } = runtime

  if (!wallet.connected || !wallet.address || !wallet.wallet) {
    throw markPreflight(
      createStellarError("WALLET_NOT_CONNECTED", "Wallet not connected. Call connect() first.")
    )
  }
  if (!wallet.wallet) {
    throw markPreflight(createStellarError("WALLET_NOT_CONNECTED", "No wallet adapter selected."))
  }
  if (!canSignTransactions()) {
    throw markPreflight(
      createStellarError(
        "VALIDATION_ERROR",
        "Contract invocation is only available in the browser or React Native. " +
          'Move your component to a "use client" boundary in Next.js / Remix.'
      )
    )
  }
  if (wallet.walletNetwork && wallet.network !== wallet.walletNetwork) {
    throw markPreflight(
      createStellarError(
        "WRONG_NETWORK",
        `Network mismatch: Provider is on ${wallet.network} but wallet is on ${wallet.walletNetwork}. ` +
          `Switch your wallet to ${wallet.network} or call refreshWalletNetwork() to update.`
      )
    )
  }

  const { contractId, method, scArgs, invalidateAddress } = options

  const server = new SorobanRpc.Server(networkConfig.sorobanUrl, {
    allowHttp: networkConfig.sorobanUrl.startsWith("http://"),
  })
  const horizon = getHorizonServer(networkConfig)
  const accountInfo = await horizon.loadAccount(wallet.address)
  const account = new Account(wallet.address, accountInfo.sequence)

  const contract = new Contract(contractId)
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE.toString(),
    networkPassphrase: networkConfig.networkPassphrase,
  })
    .addOperation(contract.call(method, ...scArgs))
    .setTimeout(runtime.transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT)
    .build()

  const simResult = await server.simulateTransaction(tx)
  if (SorobanRpc.Api.isSimulationError(simResult)) {
    throw createStellarError("SIMULATION_FAILED", `Simulation error: ${simResult.error}`)
  }
  if (!SorobanRpc.Api.isSimulationSuccess(simResult)) {
    throw createStellarError("SIMULATION_FAILED", "Simulation did not return a successful result.")
  }

  const assembledTx = SorobanRpc.assembleTransaction(tx, simResult).build()

  const adapter = getWalletAdapter(wallet.wallet)
  if (!adapter) {
    throw createStellarError("WALLET_UNSUPPORTED", `Wallet adapter not found: ${wallet.wallet}`)
  }

  const signedXdr = await adapter.signTransaction(assembledTx.toXDR(), {
    address: wallet.address,
    network,
    networkPassphrase: networkConfig.networkPassphrase,
  })
  const signedTx = TransactionBuilder.fromXDR(signedXdr, networkConfig.networkPassphrase)

  const sendResult = await server.sendTransaction(signedTx)
  if (sendResult.errorResult) {
    throw createStellarError(
      "TRANSACTION_FAILED",
      `Transaction submission failed: ${sendResult.errorResult.result().switch().name}`,
      { raw: sendResult, hash: sendResult.hash }
    )
  }

  const txHash = sendResult.hash
  const startTime = Date.now()
  const timeout = (runtime.transactionTimeout ?? DEFAULT_TRANSACTION_TIMEOUT) * 1000

  for (;;) {
    if (Date.now() - startTime > timeout) {
      throw createStellarError(
        "TX_TIMEOUT",
        `Transaction polling timed out after ${timeout}ms. The transaction may still ` +
          `succeed — poll ${txHash} to determine the outcome.`,
        { hash: txHash }
      )
    }

    const txStatus = await server.getTransaction(txHash)
    if (txStatus.status !== SorobanRpc.Api.GetTransactionStatus.NOT_FOUND) {
      break
    }

    await new Promise(resolve => setTimeout(resolve, 2000))
  }

  const txStatus = await server.getTransaction(txHash)
  if (txStatus.status === SorobanRpc.Api.GetTransactionStatus.FAILED) {
    throw createStellarError(
      "TRANSACTION_FAILED",
      `Transaction failed on-chain: ${(txStatus as { resultXdr?: unknown }).resultXdr}`,
      { hash: txHash }
    )
  }

  // Refresh the caller's balance so the balance shown after a transfer is fresh.
  if (invalidateAddress) {
    queryStore.invalidate(
      tokenBalanceKey(networkConfig.sorobanUrl, network, contractId, invalidateAddress)
    )
  }

  return { hash: txHash }
}

function toAddressScVal(address: string): xdr.ScVal {
  return new Address(address).toScVal()
}

function toAmountScVal(amount: bigint): xdr.ScVal {
  return xdr.ScVal.scvI128(amount)
}
