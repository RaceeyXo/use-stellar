// Stellar React SDK - React-free Core Runtime Export
// ────────────────────────────────────────────────────────────────────────────
// This entry point provides framework-neutral runtime, cache, wallet-adapter,
// error, utility, and type APIs without loading React or React-specific
// declarations. Suitable for Vue adapters, server-side tools, and future
// framework implementations.

// ── Runtime & Cache ────────────────────────────────────────────────────────
export { QueryStore } from "./cache/store"
export { createQueryObserver } from "./cache/observer"
export type {
  QueryObserver,
  QueryObserverOptions,
  QueryObserverSettableOptions,
  QueryObserverSnapshot,
  QueryObserverListener,
} from "./cache/observer"
export type { CacheEntry, CacheListener, QueryConfig } from "./cache/types"
export { DEFAULT_STALE_TIME, DEFAULT_GC_TIME } from "./cache/types"
export {
  accountKey,
  transactionKey,
  transactionHistoryKey,
  paymentsKey,
  paymentPathsKey,
  assetKey,
  claimableBalanceKey,
  federationKey,
  sorobanContractKey,
  tradesKey,
  tradeAggregationsKey,
  serializeKey,
} from "./cache/keys"
export {
  ANONYMOUS_SIMULATION_SOURCE,
  argsKey,
  isValidContractId,
  simulateContractCall,
} from "./queries/soroban"
export type { SimulateContractCallOptions } from "./queries/soroban"
export {
  readTokenBalance,
  readTokenDecimals,
  readTokenSymbol,
  readTokenName,
  readTokenAllowance,
  readTokenMetadata,
  formatBalance,
  parseBalance,
  tokenBalanceKey,
  tokenMetadataKey,
  TOKEN_METADATA_STALE_TIME,
} from "./queries/token"
export { transfer as tokenTransfer, approve as tokenApprove } from "./actions/tokenTransfer"
export type {
  TokenTransferOptions,
  TokenApproveOptions,
  TokenTransferRuntime,
} from "./actions/tokenTransfer"
export {
  fetchTradeAggregations,
  roundToResolution,
  isSupportedResolution,
  SUPPORTED_RESOLUTIONS,
} from "./queries/tradeAggregations"
export {
  createContractEventPoller,
  DEFAULT_BUFFER_SIZE,
  DEFAULT_POLL_INTERVAL,
} from "./runtime/contractEventPoller"
export type {
  ContractEventPoller,
  ContractEventPollerListener,
  ContractEventPollerOptions,
  ContractEventPollerSnapshot,
} from "./runtime/contractEventPoller"
export { isPreflightError, sendPayment, SendPaymentAbortedError } from "./actions/sendPayment"
export type { SendPaymentRuntime } from "./actions/sendPayment"
export {
  addTrustline,
  AddTrustlineAbortedError,
  isPreflightError as isAddTrustlinePreflightError,
} from "./actions/addTrustline"
export type { AddTrustlineRuntime } from "./actions/addTrustline"
export { pathPayment, isPathPaymentPreflightError } from "./actions/pathPayment"
export type { PathPaymentRuntime } from "./actions/pathPayment"
export { offlineError, onlineManager } from "./runtime/onlineManager"

// ── Wallet Adapter ─────────────────────────────────────────────────────────
export { freighterAdapter } from "./wallets/freighterAdapter"
export { rabetAdapter } from "./wallets/rabetAdapter"
export { createWalletConnectAdapter } from "./wallets/walletConnectAdapter"
export type { CreateWalletConnectAdapterOptions } from "./wallets/walletConnectAdapter"
export {
  FREIGHTER_WALLET_TYPE,
  NETWORK_PASSPHRASES,
  resolveNetworkFromPassphrase,
} from "./wallets/constants"
export {
  getWalletAdapter,
  getWalletAdapters,
  hasWalletAdapter,
  registerWalletAdapter,
} from "./wallets/registry"
export type { RegisterWalletAdapterOptions } from "./wallets/registry"
export { readWalletSession } from "./runtime/walletSession"
export type { PersistedWalletSession, WalletSessionStorage } from "./runtime/walletSession"
export { WalletAdapterError } from "./wallets/types"
export type {
  SignTransactionOptions,
  WalletAdapter,
  WalletAdapterErrorCode,
  WalletAdapterMetadata,
  WalletChange,
  WalletConnection,
  WalletNetworkDetails,
  WalletNetworkState,
} from "./wallets/types"

// ── Errors ─────────────────────────────────────────────────────────────────
export {
  STELLAR_ERROR_CODES,
  DEFAULT_ERROR_MESSAGES,
  isStellarErrorCode,
  type StellarErrorCode,
} from "./errors/codes"
export { StellarError, isStellarError, type StellarErrorOptions } from "./errors/StellarError"
export {
  createStellarError,
  toStellarError,
  toSubmissionError,
  isAbortError,
} from "./errors/factory"

// ── Utilities ──────────────────────────────────────────────────────────────
export { DEFAULT_FEE_MULTIPLIER } from "./utils/fees"
export {
  isBrowser,
  isValidAssetCode,
  isValidStellarAddress,
  shortenAddress,
  formatAmount,
  formatAssetCode,
  getNetworkConfig,
  getHorizonServer,
  isNativeAsset,
  isIssuedAsset,
  isLiquidityPoolShares,
  parseHorizonBalance,
} from "./utils/index"
export type { FeeSource } from "./utils/fees"
export { resolveFee, asFeeSource } from "./utils/fees"
export {
  isRetriable,
  getRetryAfterMs,
  getErrorStatus,
  computeBackoffDelay,
  sleep,
} from "./utils/retryWithBackoff"

// ── Types ──────────────────────────────────────────────────────────────────
export type {
  StellarNetwork,
  NetworkConfig,
  CustomNetworkConfig,
  Asset,
  NativeAsset,
  IssuedAsset,
  Balance,
  AccountInfo,
  ClaimableBalance,
  ClaimableBalanceClaimant,
  NormalizedPayment,
  TransactionResult,
  TransactionStatus,
  SendPaymentOptions,
  SendPaymentResult,
  WalletType,
  WalletNetworkId,
  WalletState,
  FeeOptions,
  FeeUrgency,
  ContractSpecLike,
  ContractEvent,
  ContractCallOptions,
  UseContractEventsOptions,
  AddTrustlineOptions,
  PathPaymentOptions,
  TokenBalance,
  TokenMetadata,
  UseTokenOptions,
  UseTokenReturn,
  TradeAggregation,
  TradeAggregationResolution,
  UseTradeAggregationsOptions,
  UseTradeAggregationsReturn,
} from "./types"
export { NETWORK_CONFIGS, getNetworkPassphrase } from "./types"
export * from "./queries/account"
export * from "./queries/asset"
export * from "./queries/claimableBalance"
export * from "./queries/federation"
export * from "./queries/payments"
export * from "./queries/transaction"
