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
  operationsKey,
  paymentPathsKey,
  assetKey,
  claimableBalanceKey,
  federationKey,
  anchorQuoteKey,
  sorobanContractKey,
  tradesKey,
  liquidityPoolKey,
  contractDataKey,
  tradeAggregationsKey,
  tokenBalanceKey,
  tokenMetadataKey,
  serializeKey,
} from "./cache/keys"
export {
  ANONYMOUS_SIMULATION_SOURCE,
  argsKey,
  isValidContractId,
  simulateContractCall,
} from "./queries/soroban"
export type { SimulateContractCallOptions } from "./queries/soroban"
export { getContractData, scValToBase64 } from "./queries/contractData"
export {
  readTokenBalance,
  readTokenDecimals,
  readTokenSymbol,
  readTokenName,
  readTokenAllowance,
  readTokenMetadata,
  formatTokenAmount,
  parseTokenAmount,
  tokenAddressScVal,
  tokenAmountScVal,
  TOKEN_METADATA_STALE_TIME,
} from "./queries/token"
export type {
  TokenReadOptions,
  TokenBalanceReadOptions,
  TokenAllowanceReadOptions,
} from "./queries/token"
export { transferToken, approveToken, DEFAULT_APPROVAL_LEDGERS } from "./actions/tokenTransfer"
export type { TokenTransferOptions, TokenApproveOptions } from "./actions/tokenTransfer"
export {
  fetchTradeAggregations,
  roundTradeAggregationRange,
  isSupportedResolution,
  SUPPORTED_RESOLUTIONS,
  MAX_TRADE_AGGREGATION_BUCKETS,
} from "./queries/tradeAggregations"
export type { TradeAggregationsOptions } from "./queries/tradeAggregations"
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
export {
  removeTrustline,
  RemoveTrustlineAbortedError,
  isPreflightError as isRemoveTrustlinePreflightError,
} from "./actions/removeTrustline"
export type { RemoveTrustlineRuntime } from "./actions/removeTrustline"
export { pathPayment, isPathPaymentPreflightError } from "./actions/pathPayment"
export type { PathPaymentRuntime } from "./actions/pathPayment"
export { fundWithFriendbot } from "./actions/friendbot"
export { signMessage } from "./actions/signMessage"
export type { SignMessageParams } from "./actions/signMessage"
export type { FriendbotRuntime } from "./actions/friendbot"
export { authenticateSep10, decodeSep10Expiry } from "./actions/sep10Auth"
export type { Sep10AuthRuntime, Sep10AuthOptions } from "./actions/sep10Auth"
export { getSep12Customer, putSep12Customer, deleteSep12Customer } from "./actions/sep12"
export type { Sep12Runtime } from "./actions/sep12"
export { offlineError, onlineManager } from "./runtime/onlineManager"
export { focusManager } from "./runtime/focusManager"
export {
  invalidateAccountData,
  invalidateOrderBooks,
  DEFAULT_ACCOUNT_DATA_KINDS,
  TRADING_ACCOUNT_DATA_KINDS,
  type AccountDataKind,
  type InvalidatableStore,
} from "./cache/invalidation"
export {
  normalizePollInterval,
  startFocusAwarePoller,
  type FocusAwarePollerOptions,
} from "./runtime/poller"
export {
  depositLiquidity,
  withdrawLiquidity,
  isLiquidityPoolSubmissionFailure,
  getLiquidityPoolId,
  toLiquidityPoolAsset,
} from "./actions/liquidityPool"
export {
  setOptions,
  isSetOptionsSubmissionFailure,
  buildSetOptionsOperations,
  toAccountSigningState,
  applySetOptions,
  canReachHighThreshold,
} from "./actions/setOptions"
export type { SetOptionsRuntime, AccountSigningState } from "./actions/setOptions"
export {
  claimClaimableBalance,
  isClaimSubmissionFailure,
  MAX_CLAIMS_PER_TRANSACTION,
} from "./actions/claimClaimableBalance"
export type { ClaimClaimableBalanceRuntime } from "./actions/claimClaimableBalance"
export { verifyMessage, messageHash, SEP53_MESSAGE_PREFIX } from "./utils/verifyMessage"
export type {
  LiquidityPoolRuntime,
  LiquidityPoolDepositOptions,
  LiquidityPoolWithdrawOptions,
} from "./actions/liquidityPool"
export {
  invokeContract,
  DEFAULT_SOROBAN_WRITE_TIMEOUT,
  SOROBAN_WRITE_POLL_INTERVAL,
  DEFAULT_AUTH_ENTRY_EXPIRY_LEDGERS,
} from "./actions/sorobanWrite"
export type { SorobanWriteRuntime, SorobanWriteResult } from "./actions/sorobanWrite"
export { fetchTradesPage, assetToKey, normalizeTrade } from "./queries/trades"
export type { FetchTradesPageParams, TradesPageResult, TradeRecord } from "./queries/trades"

// ── Wallet Adapter ─────────────────────────────────────────────────────────
export { freighterAdapter } from "./wallets/freighterAdapter"
export { rabetAdapter } from "./wallets/rabetAdapter"
export {
  LOBSTR_DEEP_LINK_BASE,
  LOBSTR_WALLET_TYPE,
  configureLobstrAdapter,
  createLobstrAdapter,
  getLobstrDeepLink,
  lobstrAdapter,
} from "./wallets/lobstrAdapter"
export type { LobstrAdapterOptions } from "./wallets/lobstrAdapter"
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
export { readWalletSession, getWalletSessionStorage } from "./runtime/walletSession"
export type { PersistedWalletSession, WalletSessionStorage } from "./runtime/walletSession"
export type { SessionStorageAdapter } from "./types"
// The wallet connect/disconnect/restore state machine the React provider runs,
// for adapters (Svelte) that hold wallet state in their own reactive store.
export { createWalletConnectionController } from "./runtime/walletConnection"
export type {
  WalletConnectionController,
  WalletConnectionOptions,
} from "./runtime/walletConnection"
export { detectPlatform } from "./runtime/platform"
export type { PlatformCapabilities, PlatformKind } from "./runtime/platform"
export type { AutoConnectOptions } from "./types"
export { WalletAdapterError } from "./wallets/types"
export type {
  SignMessageOptions,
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
  SEP7_MAX_MESSAGE_LENGTH,
  SEP7_SCHEME,
  createPaymentUri,
  createTransactionUri,
  parseStellarUri,
  signStellarUri,
  verifyStellarUriOrigin,
  verifyStellarUriSignature,
} from "./utils/sep7"
export type {
  ParsedPaymentUri,
  ParsedStellarUri,
  ParsedTransactionUri,
  PaymentUriOptions,
  Sep7Memo,
  TransactionUriOptions,
  VerifyStellarUriOriginOptions,
} from "./utils/sep7"
export { ESTIMATED_LEDGER_CLOSE_MS, estimateLedgers, ledgerCloseTimeMs } from "./utils/ledgerTime"
export {
  baseContractAddress,
  isValidMuxedContractAddress,
  parseMuxedContractAddress,
  toMuxedContractAddress,
} from "./utils/muxedContract"
export type { MuxedContractAddress } from "./utils/muxedContract"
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
  AnchorInfo,
  NormalizedOffer,
  OrderbookEntry,
  ClaimableBalance,
  ClaimableBalanceClaimant,
  NormalizedPayment,
  NormalizedTransaction,
  TransactionResult,
  TransactionStatus,
  SendPaymentOptions,
  MemoInput,
  SendPaymentResult,
  WalletType,
  WalletNetworkId,
  WalletState,
  FeeOptions,
  FeeUrgency,
  ContractSpecLike,
  ContractEvent,
  ContractCallOptions,
  ContractDataDurability,
  ContractDataOptions,
  ContractDataEntry,
  UseContractEventsOptions,
  AddTrustlineOptions,
  RemoveTrustlineOptions,
  Sep12Customer,
  Sep12CustomerQuery,
  Sep12FieldDescription,
  Sep12FieldType,
  Sep12FieldValue,
  Sep12ProvidedField,
  Sep12ProvidedFieldStatus,
  Sep12Status,
  Sep38Context,
  Sep38Fee,
  Sep38Quote,
  Sep38QuoteRequest,
  Sep38QuoteType,
  PathPaymentOptions,
  PaymentPath,
  UsePaymentPathsOptions,
  UseFeeStatsOptions,
  NormalizedTrade,
  LiquidityPool,
  SorobanInvokeOptions,
  SubmissionPhase,
  ClaimPredicate,
  SetOptionsOptions,
  SignerChange,
  ClaimClaimableBalanceOptions,
  SignedMessage,
  LiquidityPoolPair,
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
export { fetchLiquidityPool, toLiquidityPool } from "./queries/liquidityPool"
export * from "./queries/payments"
export * from "./queries/anchor"
export { fetchSep38Quote, validateSep38Request, sep10Subject } from "./queries/anchorQuotes"
export type { FetchSep38QuoteParams } from "./queries/anchorQuotes"
export * from "./queries/offers"
export * from "./queries/orderBook"
export * from "./queries/paymentStream"
export * from "./queries/paymentPaths"
export * from "./queries/transaction"

export { createAccount } from "./actions/createAccount"
export type { CreateAccountRuntime } from "./actions/createAccount"
export type { CreateAccountOptions } from "./types"

export { createClaimableBalance, MAX_CLAIMANTS } from "./actions/createClaimableBalance"
export type { CreateClaimableBalanceRuntime } from "./actions/createClaimableBalance"
export type {
  ClaimCondition,
  CreateClaimableBalanceClaimant,
  CreateClaimableBalanceOptions,
  CreateClaimableBalanceResult,
} from "./types"

export { accountMerge, getAccountMergeBlockers } from "./actions/accountMerge"
export type { AccountMergeRuntime, MergeableAccount } from "./actions/accountMerge"
export type { AccountMergeBlocker, AccountMergeOptions, AccountMergeResult } from "./types"

export { fetchOperationsPage, normalizeOperation } from "./queries/operations"
export type { FetchOperationsPageParams, OperationsPageResult } from "./queries/operations"
export type { NormalizedOperation, RawOperationRecord } from "./types"

export { feeBump, innerFeeRate } from "./actions/feeBump"
export type { FeeBumpRuntime } from "./actions/feeBump"
export type { FeeBumpOptions, FeeBumpResult } from "./types"

export { manageData, MAX_DATA_ENTRY_BYTES } from "./actions/manageData"
export type { ManageDataRuntime } from "./actions/manageData"
export type { ManageDataOptions } from "./types"

export { submitOperations, MAX_OPERATIONS_PER_TRANSACTION } from "./actions/submitOperations"
export type { SubmitOperationsRuntime } from "./actions/submitOperations"
export type { SubmitOperationsError, SubmitOperationsOptions } from "./types"

export { restoreContractData } from "./actions/sorobanRestore"
export type { SorobanRestoreOptions } from "./types"

export { resolveRecipient, detectRecipientKind, federationMemo } from "./queries/recipient"
export type { RecipientKind, ResolvedRecipient } from "./types"
export type { AuthEntrySigner, AuthEntrySignRequest, AuthSigner } from "./types"

export { manageOffer, createOffer, updateOffer, cancelOffer } from "./actions/manageOffer"
export type { ManageOfferRuntime } from "./actions/manageOffer"
export type { ManageOfferParams } from "./types"
export * from "./queries/feeStats"
export * from "./queries/transactionHistory"
export { turnPage } from "./queries/pagination"
export type { HorizonPage, TurnedPage } from "./queries/pagination"
