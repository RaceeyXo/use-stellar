// Stellar React SDK - Main entry point
// ── Provider ───────────────────────────────────────────────────────────────
export {
  StellarProvider,
  WALLET_SESSION_STORAGE_KEY,
  useStellarContext,
} from "./context/StellarProvider"
export type { StellarProviderProps, QueryConfig } from "./context/StellarProvider"

// ── Runtime (framework-neutral) ────────────────────────────────────────────
export { createStellarRuntime } from "./runtime/StellarRuntime"
export type {
  StellarRuntime,
  StellarRuntimeOptions,
  StellarRuntimeSnapshot,
  StellarRuntimeListener,
} from "./runtime/StellarRuntime"
export {
  readWalletSession,
  writeWalletSession,
  clearWalletSession,
  getWalletSessionStorage,
  WALLET_SESSION_STORAGE_KEY as WALLET_SESSION_KEY,
} from "./runtime/walletSession"
export type { PersistedWalletSession, WalletSessionStorage } from "./runtime/walletSession"

// ── Hooks ──────────────────────────────────────────────────────────────────
export * from "./hooks/useSorobanWrite"
export type { SorobanInvokeOptions, UseSorobanWriteReturn } from "./types"
export { useWallet } from "./hooks/useWallet"
export type { UseWalletReturn } from "./hooks/useWallet"
export { useBalance } from "./hooks/useBalance"
export type { UseBalanceOptions, UseBalanceReturn } from "./hooks/useBalance"
export { useAccount } from "./hooks/useAccount"
export type { UseAccountOptions, UseAccountReturn } from "./hooks/useAccount"
export { useAccountExists } from "./hooks/useAccountExists"
export { useSendPayment } from "./hooks/useSendPayment"
export type { UseSendPaymentReturn } from "./hooks/useSendPayment"
export { useAddTrustline } from "./hooks/useAddTrustline"
export { useRemoveTrustline } from "./hooks/useRemoveTrustline"
export { useTransaction } from "./hooks/useTransaction"
export type { UseTransactionOptions, UseTransactionReturn } from "./hooks/useTransaction"
export { useNetwork } from "./hooks/useNetwork"
export type { UseNetworkReturn } from "./hooks/useNetwork"
export { useAsset } from "./hooks/useAsset"
export type { AssetInfo, UseAssetOptions, UseAssetReturn } from "./hooks/useAsset"
export { useFederationLookup } from "./hooks/useFederationLookup"
export type {
  FederationRecord,
  UseFederationLookupOptions,
  UseFederationLookupReturn,
} from "./types"
export { resolveNetworkConfig } from "./runtime/network"
export { useSorobanContract, ANONYMOUS_SIMULATION_SOURCE } from "./hooks/useSorobanContract"
export type { UseSorobanContractReturn } from "./hooks/useSorobanContract"
export { useContractData } from "./hooks/useContractData"
export { usePaymentPaths } from "./hooks/usePaymentPaths"
export { useContractEvents } from "./hooks/useContractEvents"
export { usePathPayment } from "./hooks/usePathPayment"
export { usePayments } from "./hooks/usePayments"
export { useStreamPayments } from "./hooks/useStreamPayments"
export { useTransactionHistory } from "./hooks/useTransactionHistory"
export { usePaymentHistory } from "./hooks/usePaymentHistory"
export { useClaimableBalance } from "./hooks/useClaimableBalance"
export { isClaimable } from "./queries/claimableBalance"
export type { ClaimPredicate, SubmissionPhase } from "./types"
export type {
  UseClaimableBalanceOptions,
  UseClaimableBalanceReturn,
} from "./hooks/useClaimableBalance"
export { useFeeStats } from "./hooks/useFeeStats"
export { useAnchor } from "./hooks/useAnchor"
export type { AnchorInfo, AnchorCurrency, UseAnchorOptions, UseAnchorReturn } from "./types"
export { useTrades } from "./hooks/useTrades"
export { useToken } from "./hooks/useToken"
export { useTradeAggregations } from "./hooks/useTradeAggregations"
export { formatTokenAmount, parseTokenAmount } from "./queries/token"
// ...
export * from "./hooks/useSep10Auth"
export type { UseSep10AuthOptions, UseSep10AuthReturn } from "./types"
export { useSep12 } from "./hooks/useSep12"
export type {
  Sep12Customer,
  Sep12CustomerQuery,
  Sep12FieldDescription,
  Sep12FieldType,
  Sep12FieldValue,
  Sep12ProvidedField,
  Sep12ProvidedFieldStatus,
  Sep12Status,
  UseSep12Options,
  UseSep12Return,
} from "./types"
export { useSep38Quote } from "./hooks/useSep38Quote"
export type {
  Sep38Context,
  Sep38Fee,
  Sep38Quote,
  Sep38QuoteRequest,
  Sep38QuoteType,
  UseSep38QuoteOptions,
  UseSep38QuoteReturn,
} from "./types"
// packages/core/src/index.ts

// ...
export * from "./hooks/useOffers"
export * from "./hooks/useManagerOffer"
export type {
  UseOffersOptions,
  UseOffersReturn,
  NormalizedOffer,
  UseManageOfferReturn,
  CreateOfferOptions,
  UpdateOfferOptions,
} from "./types"
export * from "./hooks/useCreateAccount"
export type { CreateAccountOptions, UseCreateAccountReturn } from "./types"
export { useOperations } from "./hooks/useOperations"
export type {
  NormalizedOperation,
  OperationBase,
  RawOperationRecord,
  PaymentOperation,
  CreateAccountOperation,
  AccountMergeOperation,
  PathPaymentOperation,
  ChangeTrustOperation,
  OfferOperation,
  SetOptionsOperation,
  ContractCallOperation,
  UnknownOperation,
  UseOperationsOptions,
  UseOperationsReturn,
} from "./types"
export { useAvailableWallets } from "./hooks/useAvailableWallets"
export type {
  AvailableWallet,
  WalletAvailability,
  UseAvailableWalletsOptions,
  UseAvailableWalletsReturn,
} from "./types"
export { useCreateClaimableBalance } from "./hooks/useCreateClaimableBalance"
export type {
  ClaimCondition,
  CreateClaimableBalanceClaimant,
  CreateClaimableBalanceOptions,
  CreateClaimableBalanceResult,
  UseCreateClaimableBalanceReturn,
} from "./types"
export { useAccountMerge } from "./hooks/useAccountMerge"
export type {
  AccountMergeBlocker,
  AccountMergeOptions,
  AccountMergeResult,
  UseAccountMergeReturn,
} from "./types"
export { useFriendbot } from "./hooks/useFriendBot"
export type { UseFriendbotReturn } from "./types"
export { useLiquidityPool } from "./hooks/useLiquidityPool"
export type { UseLiquidityPoolOptions, UseLiquidityPoolReturn } from "./hooks/useLiquidityPool"
export { useLiquidityPoolActions } from "./hooks/useLiquidityPoolActions"
export type {
  LiquidityPoolDepositOptions,
  LiquidityPoolWithdrawOptions,
  UseLiquidityPoolActionsReturn,
} from "./hooks/useLiquidityPoolActions"
export { useFeeBump } from "./hooks/useFeeBump"
export type { FeeBumpOptions, FeeBumpResult, UseFeeBumpReturn } from "./types"
export { useManageData } from "./hooks/useManageData"
export type { ManageDataOptions, UseManageDataReturn } from "./types"
export { useSubmitOperations } from "./hooks/useSubmitOperations"
export type {
  SubmitOperationsError,
  SubmitOperationsOptions,
  UseSubmitOperationsReturn,
} from "./types"
export { useSorobanRestore } from "./hooks/useSorobanRestore"
export type { SorobanRestoreOptions, UseSorobanRestoreReturn } from "./types"
export { useResolveRecipient, DEFAULT_RECIPIENT_DEBOUNCE_MS } from "./hooks/useResolveRecipient"
export type {
  RecipientKind,
  ResolvedRecipient,
  UseResolveRecipientOptions,
  UseResolveRecipientReturn,
} from "./types"
export type { AuthEntrySigner, AuthEntrySignRequest, AuthSigner } from "./types"
export { useSetOptions } from "./hooks/useSetOptions"
export { useClaimClaimableBalance } from "./hooks/useClaimClaimableBalance"
export { useSignMessage } from "./hooks/useSignMessage"
export { verifyMessage, messageHash, SEP53_MESSAGE_PREFIX } from "./utils/verifyMessage"
export { getLiquidityPoolId } from "./actions/liquidityPool"
export type {
  SetOptionsOptions,
  SignerChange,
  UseSetOptionsReturn,
  ClaimClaimableBalanceOptions,
  UseClaimClaimableBalanceReturn,
  SignedMessage,
  UseSignMessageReturn,
  LiquidityPoolPair,
} from "./types"
export type { SignMessageOptions } from "./wallets/types"

export * from "./hooks/useOrderBook"
export type { OrderbookEntry, UseOrderbookOptions, UseOrderbookReturn } from "./types"
import {
  WalletAdapterError,
  getWalletAdapter,
  getWalletAdapters,
  hasWalletAdapter,
  registerWalletAdapter,
} from "./wallets"

export {
  WalletAdapterError,
  getWalletAdapter,
  getWalletAdapters,
  hasWalletAdapter,
  registerWalletAdapter,
}

import { freighterAdapter } from "./wallets/freighterAdapter"
import { albedoAdapter } from "./wallets/albedoAdapter"
import { rabetAdapter } from "./wallets/rabetAdapter"
import { xbullAdapter } from "./wallets/xbullAdapter"
import { hotWalletAdapter } from "./wallets/hotWalletAdapter"
import { configureTrezorAdapter, trezorAdapter } from "./wallets/trezorAdapter"
export type { TrezorAdapterConfig } from "./wallets/trezorAdapter"
import {
  FREIGHTER_WALLET_TYPE,
  NETWORK_PASSPHRASES,
  resolveNetworkFromPassphrase,
} from "./wallets/constants"

registerWalletAdapter(freighterAdapter, { override: true })
registerWalletAdapter(albedoAdapter, { override: true })
registerWalletAdapter(xbullAdapter, { override: true })
registerWalletAdapter(rabetAdapter, { override: true })
registerWalletAdapter(hotWalletAdapter, { override: true })
registerWalletAdapter(trezorAdapter, { override: true })

export {
  FREIGHTER_WALLET_TYPE,
  NETWORK_PASSPHRASES,
  freighterAdapter,
  albedoAdapter,
  rabetAdapter,
  xbullAdapter,
  hotWalletAdapter,
  trezorAdapter,
  configureTrezorAdapter,
  resolveNetworkFromPassphrase,
}

// ── Errors ─────────────────────────────────────────────────────────────────
export {
  StellarError,
  createStellarError,
  toStellarError,
  isStellarError,
  isStellarErrorCode,
  isAbortError,
  STELLAR_ERROR_CODES,
  DEFAULT_ERROR_MESSAGES,
} from "./errors"
export type { StellarErrorCode, StellarErrorOptions } from "./errors"

// ── Utilities ────────────────────────────────────────────────────────────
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
export { focusManager, FocusManager } from "./runtime/focusManager"
export type { FocusListener, FocusManagerOptions, FocusPlatform } from "./runtime/focusManager"
export type { PlatformCapabilities, PlatformKind } from "./runtime/platform"
export { detectPlatform, NATIVE_PLATFORM, createPlatformCapabilities } from "./runtime/platform"
export { onlineManager, OnlineManager, offlineError } from "./runtime/onlineManager"
export type { OnlineListener, OnlineEventSetup } from "./runtime/onlineManager"
export { NETWORK_CONFIGS, getNetworkPassphrase } from "./types"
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
} from "./utils"

// ── Types ──────────────────────────────────────────────────────────────────
export type {
  StellarNetwork,
  NetworkConfig,
  CustomNetworkConfig,
  AutoConnectOptions,
  SessionStorageAdapter,
  WalletType,
  WalletNetworkId,
  WalletState,
  Asset,
  NativeAsset,
  IssuedAsset,
  Balance,
  AccountInfo,
  TransactionResult,
  TransactionStatus,
  SendPaymentOptions,
  MemoInput,
  SendPaymentResult,
  UseAddTrustlineReturn,
  AddTrustlineOptions,
  UseRemoveTrustlineReturn,
  RemoveTrustlineOptions,
  NormalizedPayment,
  ContractCallOptions,
  ContractDataDurability,
  ContractDataOptions,
  ContractDataEntry,
  UseContractDataReturn,
  ContractSpecLike,
  ContractEvent,
  UseContractEventsOptions,
  UseContractEventsReturn,
  FeeOptions,
  FeeUrgency,
  UseFeeStatsOptions,
  UseFeeStatsReturn,
  PaymentPath,
  UsePaymentPathsOptions,
  UsePaymentPathsReturn,
  PathPaymentOptions,
  UsePathPaymentReturn,
  StellarContextValue,
  UsePaymentsOptions,
  UsePaymentsReturn,
  UseStreamPaymentsOptions,
  UseStreamPaymentsReturn,
  UseTransactionHistoryOptions,
  UseTransactionHistoryReturn,
  NormalizedTransaction,
  UsePaymentHistoryOptions,
  UsePaymentHistoryReturn,
  ClaimableBalance,
  ClaimableBalanceClaimant,
  UseAccountExistsOptions,
  UseAccountExistsReturn,
  AccountExistsReason,
  NormalizedTrade,
  UseTradesOptions,
  UseTradesReturn,
  TokenBalance,
  TokenMetadata,
  UseTokenOptions,
  UseTokenReturn,
  TradeAggregation,
  TradeAggregationResolution,
  UseTradeAggregationsOptions,
  UseTradeAggregationsReturn,
} from "./types"
export type {
  RegisterWalletAdapterOptions,
  SignTransactionOptions,
  WalletAdapter,
  WalletAdapterErrorCode,
  WalletAdapterMetadata,
  WalletChange,
  WalletConnection,
  WalletNetworkDetails,
  WalletNetworkState,
} from "./wallets"
