import type { WalletConnectionController } from "../runtime/walletConnection"
import type { Dispatch, SetStateAction } from "react"
import type { StellarError } from "../errors"
import type { QueryStore } from "../cache"
import type { PlatformCapabilities } from "../runtime"
import type { xdr } from "@stellar/stellar-sdk"

export type { QueryConfig } from "../cache"

export type { StellarError, StellarErrorCode } from "../errors"
export type { AssetInfo, UseAssetOptions, UseAssetReturn } from "../hooks/useAsset"

/**
 * Submission phase for write operations.
 */
export type SubmissionPhase = "idle" | "building" | "signing" | "submitting" | "confirming"

/**
 * Represents the Stellar network environment.
 */
export type StellarNetwork = "testnet" | "mainnet" | "futurenet" | "custom"

/**
 * Configuration details for a specific Stellar network.
 */
export interface NetworkConfig {
  network: StellarNetwork
  horizonUrl: string
  sorobanUrl?: string
  networkPassphrase: string
  friendbotUrl?: string
}

export interface SorobanInvokeOptions {
  contractId: string
  method: string
  /** Explicit XDR arguments to prevent type mismatches on write paths */
  args?: xdr.ScVal[]
  /** Inclusion fee in stroops. The resource fee is derived from simulation automatically. */
  fee?: string
  /** Poll timeout in ms before giving up and surfacing TX_TIMEOUT (default 30000). */
  timeout?: number
  /**
   * Signs an authorization entry for an account other than the connected
   * wallet, for example the other side of an atomic swap. Called once per
   * entry the simulation says needs a signature. Return the signed entry, or
   * `null` to let the connected wallet try (when its adapter has
   * `signAuthEntry`).
   */
  signAuthEntry?: AuthEntrySigner
  /**
   * Signers for addresses whose authorization is not an Ed25519 signature:
   * a contract account that checks an ML-DSA (post-quantum, CAP-87),
   * passkey or HSM signature in its `__check_auth`. Each entry the simulation
   * says needs `address`'s approval is passed to that signer, which returns
   * the signature as the contract expects it. Tried before `signAuthEntry`
   * and the wallet.
   */
  authSigners?: AuthSigner[]
  /**
   * How many ledgers a signed authorization entry stays valid, counted from
   * the simulation's latest ledger. Default
   * {@link DEFAULT_AUTH_ENTRY_EXPIRY_LEDGERS} (60, about five minutes).
   */
  authEntryExpiryLedgers?: number
}

/**
 * Signs Soroban authorization entries for one address with any signature
 * scheme (#741). `sign` receives the entry's 32-byte signing payload (the
 * SHA-256 of its `HashIdPreimage`) and the entry, and returns either the
 * signature bytes, written as `scvBytes`, or a complete `xdr.ScVal` written
 * into the credentials exactly as given. The contract at `address` verifies
 * it, for example with the ML-DSA host functions Protocol 30 adds.
 */
export interface AuthSigner {
  /** The account or contract (`G...` or `C...`) this signer approves for. */
  address: string
  sign: (
    payload: Uint8Array,
    entry: xdr.SorobanAuthorizationEntry
  ) => Promise<Uint8Array | xdr.ScVal> | Uint8Array | xdr.ScVal
}

/** What {@link AuthEntrySigner} receives for one authorization entry. */
export interface AuthEntrySignRequest {
  /** The G... (or C...) address whose approval the entry needs. */
  address: string
  /** The unsigned entry, as the simulation returned it. */
  entry: xdr.SorobanAuthorizationEntry
  /** The ledger the signature should expire at. */
  validUntilLedgerSeq: number
  networkPassphrase: string
}

/**
 * Signs one Soroban authorization entry. Resolve with the signed entry (an
 * `xdr.SorobanAuthorizationEntry` or its base64 XDR), or with `null` when this
 * signer does not hold the key for `request.address`.
 */
export type AuthEntrySigner = (
  request: AuthEntrySignRequest
) => Promise<xdr.SorobanAuthorizationEntry | string | null | undefined>

export interface UseSorobanWriteReturn<T = unknown> {
  invoke: (options: SorobanInvokeOptions) => Promise<{ hash: string; result: T }>
  loading: boolean
  error: StellarError | null
  result: { hash: string; result: T } | null
  phase: SubmissionPhase
  reset: () => void
}

export interface SorobanRestoreOptions {
  /** Inclusion fee in stroops (default "100"). The resource fee from the simulation is added to it. */
  fee?: string
  /** Poll timeout in ms before giving up and surfacing TX_TIMEOUT (default 30000). */
  timeout?: number
}

/** Return value from the `useSorobanRestore` hook. */
export interface UseSorobanRestoreReturn {
  /** Restores the data named by the `RESTORE_PREAMBLE_REQUIRED` error `invoke()` threw. */
  restore: (error: StellarError, options?: SorobanRestoreOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}

/**
 * Partial override for custom Horizon / Soroban RPC endpoints.
 * Pass this to `StellarProvider` to bypass the built-in SDF defaults.
 *
 * @example
 * // Private infrastructure or rate-limit avoidance:
 * <StellarProvider
 *   network="mainnet"
 *   networkConfig={{
 *     horizonUrl: "https://horizon.my-node.com",
 *     sorobanUrl: "https://rpc.my-node.com",
 *   }}
 * />
 */
export interface CustomNetworkConfig {
  horizonUrl: string
  sorobanUrl: string
  networkPassphrase?: string
  /** Friendbot endpoint for local and custom test networks. */
  friendbotUrl?: string
}

export interface UseSep10AuthOptions {
  /** Anchor home domain, e.g. `"testanchor.stellar.org"`. */
  homeDomain: string
  /** Defaults to the connected wallet address. */
  account?: string
  /** Optional muxed/memo sub-account, per SEP-10. */
  memo?: string
  /** Client domain for client attribution. Advanced; omit for most uses. */
  clientDomain?: string
  /**
   * Adds the client domain's signature to the challenge. Required with
   * `clientDomain`. It receives the challenge already signed by the wallet and
   * must return it with the client domain signature added. Call your own
   * server from it: the client domain's secret key must never be in the app.
   * See the useSep10Auth docs for a server route that signs only challenges.
   */
  signClientDomain?: (xdr: string, networkPassphrase: string) => Promise<string>
  /**
   * Opt-in persistence. If true, the JWT is saved in localStorage.
   * NOTE: This exposes the credential to XSS attacks. Default is `false`.
   */
  persist?: boolean
  /** Persistence backend. Defaults to localStorage when persistence is enabled. */
  storage?: "local" | "session" | SessionStorageAdapter
}

export interface UseSep10AuthReturn {
  /** The JWT, or `null` when unauthenticated or expired. */
  token: string | null
  /** Decoded `exp` as a Date, so a caller can pre-emptively re-auth. */
  expiresAt: Date | null
  authenticated: boolean
  loading: boolean
  error: StellarError | null
  authenticate: () => Promise<string>
  logout: () => void
}

export interface NormalizedOffer {
  id: string
  seller: string
  selling: Asset
  buying: Asset
  amount: string
  priceR: { n: number; d: number }
  price: string
}

export interface UseOffersOptions {
  address?: string | null
  limit?: number
  order?: "asc" | "desc"
  cursor?: string
}

export interface UseOffersReturn {
  offers: NormalizedOffer[]
  loading: boolean
  error: StellarError | null
  refetch: () => void
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
}

export interface CreateOfferOptions extends FeeOptions {
  selling: Asset
  buying: Asset
  amount: string
  price: string | { n: number; d: number }
  /** Which operation to use. Defaults to "sell". */
  side?: "sell" | "buy"
}

export interface UpdateOfferOptions extends FeeOptions {
  selling: Asset
  buying: Asset
  amount: string
  price: string | { n: number; d: number }
  /** Which operation to use. Defaults to "sell". */
  side?: "sell" | "buy"
}

export interface CreateAccountOptions extends FeeOptions {
  destination: string
  /** In XLM. Must meet the network's current base reserve. */
  startingBalance: string
}

export interface UseCreateAccountReturn {
  createAccount: (options: CreateAccountOptions) => Promise<TransactionResult>
  loading: boolean
  error: StellarError | null
  result: TransactionResult | null
  phase: SubmissionPhase
  reset: () => void
}

/**
 * Pre-defined configurations for supported Stellar networks.
 */
export const NETWORK_PASSPHRASES: Record<Exclude<StellarNetwork, "custom">, string> = {
  testnet: "Test SDF Network ; September 2015",
  mainnet: "Public Global Stellar Network ; September 2015",
  futurenet: "Test SDF Future Network ; October 2022",
}

export interface UseFriendbotReturn {
  /**
   * Funds the provided address via Friendbot.
   * Defaults to the connected wallet address if omitted.
   */
  fund: (address?: string) => Promise<void>
  loading: boolean
  error: StellarError | null
  funded: boolean
}

/**
 * Pre-defined configurations for supported Stellar networks.
 * The passphrase for a network, or `undefined` for `"custom"`.
 *
 * Use this rather than indexing {@link NETWORK_PASSPHRASES} directly: a custom
 * network genuinely has no known passphrase, and `undefined` says so instead
 * of handing back the wrong one.
 */
export function getNetworkPassphrase(network: StellarNetwork): string | undefined {
  return network === "custom" ? undefined : NETWORK_PASSPHRASES[network]
}

export interface OrderbookEntry {
  /** Exact price as a rational — use this for arithmetic. */
  priceR: { n: number; d: number }
  /** Precise decimal string derived from priceR. Display only. */
  price: string
  amount: string
}

export interface UseOrderbookOptions {
  selling: Asset
  buying: Asset
  limit?: number
  watch?: boolean
  interval?: number
  enabled?: boolean
}

export interface UseOrderbookReturn {
  bids: OrderbookEntry[]
  asks: OrderbookEntry[]
  /** null when either side is empty. */
  spread: string | null
  midPrice: string | null
  loading: boolean
  error: StellarError | null
  lastUpdated: Date | null
  refetch: () => Promise<void>
}

/**
 * Pre-defined configurations for the networks with published endpoints.
 *
 * `custom` has no entry: its endpoints and passphrase come from
 * `networkConfig`, and the provider throws if they are missing.
 */
export const NETWORK_CONFIGS: Record<Exclude<StellarNetwork, "custom">, NetworkConfig> = {
  testnet: {
    network: "testnet",
    horizonUrl: "https://horizon-testnet.stellar.org",
    sorobanUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: NETWORK_PASSPHRASES.testnet,
    friendbotUrl: "https://friendbot.stellar.org",
  },
  mainnet: {
    network: "mainnet",
    horizonUrl: "https://horizon.stellar.org",
    networkPassphrase: NETWORK_PASSPHRASES.mainnet,
  },
  futurenet: {
    network: "futurenet",
    horizonUrl: "https://horizon-futurenet.stellar.org",
    sorobanUrl: "https://rpc-futurenet.stellar.org",
    networkPassphrase: NETWORK_PASSPHRASES.futurenet,
    friendbotUrl: "https://friendbot-futurenet.stellar.org",
  },
}

/**
 * Supported wallet providers.
 *
 * The built-in types keep autocomplete, while `(string & {})` lets an
 * application or a wallet vendor register its own adapter with
 * `registerWalletAdapter()` and pass that type to `connect()`.
 */
export type WalletType =
  | "freighter"
  | "albedo"
  | "xbull"
  | "rabet"
  | "hot"
  | "trezor"
  | "lobstr"
  | "walletconnect"
  | (string & {})

/**
 * The current state of the wallet connection.
 */
export interface WalletState {
  connected: boolean
  connecting: boolean
  address: string | null
  network: StellarNetwork | null // Network from provider config
  wallet: WalletType | null
  error: StellarError | null
  walletNetwork: WalletNetworkId | null // Actual network from wallet extension
  walletName: string | null
  /**
   * Raw passphrase reported by the wallet, present when `walletNetwork` is
   * set. Optional so existing code that builds a `WalletState` by hand keeps
   * compiling.
   */
  walletNetworkPassphrase?: string | null
}

/**
 * Represents the native Stellar asset (XLM).
 */
export type NativeAsset = "XLM"

/**
 * Represents a custom issued asset on the Stellar network.
 */
export interface IssuedAsset {
  code: string
  issuer: string
}

export interface LiquidityPoolAsset {
  asset: "liquidity_pool_shares"
  liquidityPoolId: string
}

/**
 * Extended asset information with validation metadata.
 */
export interface AssetMetadata extends IssuedAsset {
  verified: boolean
  timestamp: number
}

/**
 * Can be either a native asset, an issued asset, or liquidity pool shares.
 */
export type Asset = NativeAsset | IssuedAsset | "liquidity_pool_shares"

/**
 * Represents a Stellar AMM Liquidity Pool.
 */
export interface LiquidityPool {
  id: string
  fee_bp: number
  type: string
  total_trustlines: string
  total_shares: string
  reserves: { asset: string; amount: string }[]
}

/**
 * Represents a balance entry for an account.
 */
export type Balance =
  | {
      asset: "XLM"
      balance: string
    }
  | {
      asset: {
        code: string
        issuer: string
      }
      balance: string
      limit: string
      /**
       * The issuer has authorized this trustline to send and receive. `false`
       * for a trustline that is frozen or not yet approved (regulated assets).
       * Undefined when Horizon did not say.
       */
      authorized?: boolean
      /**
       * The trustline may keep its existing offers but not send or receive:
       * the issuer has partly revoked it.
       */
      authorizedToMaintainLiabilities?: boolean
      /** The issuer can claw this balance back (CAP-35). */
      clawbackEnabled?: boolean
    }
  | {
      asset: "liquidity_pool_shares"
      balance: string
      liquidityPoolId: string
    }

/**
 * Detailed account information from the Stellar network.
 */
export interface AccountInfo {
  address: string
  sequence: string
  balances: Balance[]
  subentryCount: number
  thresholds: {
    lowThreshold: number
    medThreshold: number
    highThreshold: number
  }
  signers: {
    key: string
    weight: number
    type: string
  }[]
  /**
   * The account's data entries (`manageData`), keyed by name, with each value
   * decoded from base64 to UTF-8 text. `undefined` when the account has none.
   */
  data?: Record<string, string>
}

/**
 * The current status of a transaction on the network.
 */
export type TransactionStatus = "pending" | "success" | "failed" | "not_found"

/**
 * Result details from a submitted or queried transaction.
 */
export interface TransactionResult {
  hash: string
  status: TransactionStatus
  ledger?: number
  createdAt?: string
  fee?: string
  envelope?: string
}

/**
 * Fee controls shared by every hook that builds a Horizon transaction.
 *
 * Stellar prices transactions by auction: each ledger has limited capacity,
 * and when more transactions are submitted than fit, the network takes the
 * highest bidders and rejects the rest with `tx_insufficient_fee`.
 *
 * **A fee is a maximum bid, not a charge.** The network only ever takes what
 * it needs to include your transaction, so bidding generously costs nothing in
 * the common case and is what keeps a transaction landing during congestion.
 */
export interface FeeOptions {
  /**
   * Explicit fee in stroops, per operation. Wins over everything else.
   *
   * @example
   * send({ to, asset: "XLM", amount: "10", fee: "10000" })
   */
  fee?: string
  /**
   * Multiplier applied to the network's current base fee, fetched from
   * Horizon at build time. Defaults to {@link DEFAULT_FEE_MULTIPLIER}.
   *
   * @example
   * send({ to, asset: "XLM", amount: "10", feeMultiplier: 10 })
   */
  feeMultiplier?: number
}

/** How aggressively {@link UseFeeStatsReturn.suggested} should bid. */
export type FeeUrgency = "low" | "normal" | "high"

export interface UseFeeStatsOptions {
  /** When true, re-fetch fee stats on an interval. Default false. */
  watch?: boolean
  /** Polling interval in ms when `watch` is true. Default 10000. */
  interval?: number
}

export interface UseFeeStatsReturn {
  /** `last_ledger_base_fee` from Horizon, in stroops. */
  baseFee: string
  /** Charged-fee percentiles from the last 5 ledgers, in stroops. */
  percentiles: Record<"p10" | "p50" | "p90" | "p95" | "p99", string>
  /**
   * True when `fee_charged.mode` is strictly greater than
   * `last_ledger_base_fee`. A quiet ledger keeps those two equal; any gap
   * means the most common inclusion fee beat the protocol floor.
   */
  isSurging: boolean
  /**
   * Returns a max fee bid in stroops. `"low"` → p50, `"normal"` (default) →
   * p90, `"high"` → p99 of `fee_charged`. Never a number.
   */
  suggested: (urgency?: FeeUrgency) => string
  loading: boolean
  error: StellarError | null
  lastUpdated: Date | null
  /** True when a refresh failed but the last successful fee data is retained. */
  isStale: boolean
  refetch: () => Promise<void>
}

/**
 * A memo to attach to a payment. A bare string is treated as `MEMO_TEXT`.
 *
 * - `text`: <= 28 UTF-8 bytes
 * - `id`: unsigned 64-bit integer as a string; do not parse it to a JavaScript `number`
 * - `hash` / `return`: exactly 64 hexadecimal characters (32 bytes)
 */
export type MemoInput =
  | string
  | { type: "text"; value: string }
  | { type: "id"; value: string }
  | { type: "hash"; value: string }
  | { type: "return"; value: string }

/**
 * Options for sending a payment transaction.
 */
export interface SendPaymentOptions extends FeeOptions {
  to: string
  asset: Asset
  amount: string
  memo?: MemoInput
}

/**
 * Result returned after a payment is sent.
 */
export interface SendPaymentResult {
  hash: string
  status: TransactionStatus
}

/**
 * The two assets of a constant product liquidity pool, in either order.
 * `fee` is the pool fee in basis points; the protocol only supports 30.
 */
export interface LiquidityPoolPair {
  assetA: NativeAsset | IssuedAsset
  assetB: NativeAsset | IssuedAsset
  fee?: number
}

/**
 * Options for adding a trustline: either an issued asset, or the shares of a
 * liquidity pool, which an account must trust before its first deposit.
 */
export type AddTrustlineOptions = FeeOptions & {
  limit?: string
} & ({ asset: IssuedAsset; pool?: never } | { pool: LiquidityPoolPair; asset?: never })

/**
 * Return value from the `useAddTrustline` hook.
 */
export interface UseAddTrustlineReturn {
  addTrustline: (options: AddTrustlineOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}

/**
 * Options for removing a trustline to an asset.
 */
export interface RemoveTrustlineOptions extends FeeOptions {
  asset: IssuedAsset
}

/**
 * Return value from the `useRemoveTrustline` hook.
 */
export interface UseRemoveTrustlineReturn {
  removeTrustline: (options: RemoveTrustlineOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}

/**
 * A normalized payment record for display or processing.
 */
export interface NormalizedPayment {
  id: string
  txHash: string
  type: string
  from: string
  to: string
  amount: string
  asset: Asset
  direction: "incoming" | "outgoing"
  createdAt: string
}

/**
 * Options for calling a Soroban smart contract.
 */
export interface ContractCallOptions {
  contractId: string
  method: string
  /**
   * Call arguments. `xdr.ScVal` values are the primary path and pass through
   * untouched; a bare `number` or `string` is ambiguous in Soroban's type
   * system and is rejected with an error naming the XDR type to use.
   */
  args?: unknown[]
  /**
   * The contract's parsed spec. When supplied, arguments are converted against
   * the parameter types the contract itself declares, and the return value is
   * decoded against its declared return type.
   *
   * @example
   * const spec = new contract.Spec(specEntries)
   */
  spec?: ContractSpecLike
  /**
   * Account to simulate as. Defaults to the connected wallet address, then to
   * a documented placeholder when no wallet is connected.
   */
  sourceAccount?: string
}

/**
 * Which storage a contract data entry lives in. Persistent entries can be
 * restored after they are archived; temporary entries are deleted for good.
 */
export type ContractDataDurability = "persistent" | "temporary"

export interface ContractDataOptions {
  /** The contract that owns the entry: a C-prefixed 56-character address. */
  contractId: string
  /**
   * The storage key, as an `xdr.ScVal`. A bare string is ambiguous (Symbol,
   * String or Address), so the key must name its type explicitly.
   *
   * @example
   * xdr.ScVal.scvSymbol("COUNTER")
   */
  key: xdr.ScVal
  /** Default: `"persistent"`. */
  durability?: ContractDataDurability
}

/** A contract data entry read straight from the ledger. */
export interface ContractDataEntry<T = unknown> {
  /** The stored value, decoded with `scValToNative`. */
  value: T
  /**
   * The last ledger the entry is live for. After it the entry is archived
   * (persistent) or deleted (temporary). `null` when the RPC does not report it.
   */
  liveUntilLedger: number | null
  /** The ledger that last changed the entry, or `null` when not reported. */
  lastModifiedLedger: number | null
}

export interface UseContractDataReturn<T = unknown> {
  /** The entry, or `null` while loading, on error, or when no such entry exists. */
  data: ContractDataEntry<T> | null
  loading: boolean
  error: StellarError | null
  refetch: () => void
}

export interface ClaimableBalanceClaimant {
  destination: string
  predicate: ClaimPredicate
}

/**
 * A claimant's condition, in Horizon's JSON shape. Predicates nest: `and` and
 * `or` hold two predicates, `not` holds one.
 *
 * - `unconditional`: claimable at any time.
 * - `abs_before`: claimable before this time (RFC 3339). Horizon also sends
 *   `abs_before_epoch`, in seconds, which stays exact for far-future limits.
 * - `rel_before`: claimable within this many seconds of the balance being
 *   created. The network turns this into `abs_before` when the balance is
 *   created, so Horizon rarely returns it.
 */
export type ClaimPredicate =
  | { unconditional: true }
  | { and: ClaimPredicate[] }
  | { or: ClaimPredicate[] }
  | { not: ClaimPredicate }
  | { abs_before: string; abs_before_epoch?: string }
  | { rel_before: string }

export interface ClaimableBalance {
  id: string
  asset: string
  amount: string
  claimants: ClaimableBalanceClaimant[]
  sponsor?: string
  /** Close time of the ledger that last changed the balance; the origin for `rel_before`. */
  lastModifiedTime?: string
}

/**
 * Options controlling whether a wallet session survives a page reload.
 *
 * Autoconnect is **off by default** — enabling it is an explicit choice,
 * because it changes what happens on mount for an existing consumer.
 */
export interface AutoConnectOptions {
  /** Restore the wallet session on mount. Defaults to `false`. */
  enabled?: boolean
  /**
   * Also persist the connected public address, so a UI can render it during
   * the moment between mount and the wallet answering. Defaults to `false`.
   *
   * Only ever the public address. Nothing secret is persisted — a wallet
   * adapter holds no key material.
   */
  persistAddress?: boolean
  /** Where to persist. Defaults to `"local"` (`localStorage`). */
  storage?: "local" | "session" | SessionStorageAdapter
}

/** Storage-compatible adapter for persisting non-secret wallet session metadata. */
export interface SessionStorageAdapter {
  getItem(key: string): string | null | Promise<string | null>
  setItem(key: string, value: string): void | Promise<void>
  removeItem(key: string): void | Promise<void>
}

/**
 * Context value provided by the StellarProvider.
 */
export interface StellarContextValue {
  network: StellarNetwork
  networkConfig: NetworkConfig
  wallet: WalletState
  setWallet: Dispatch<SetStateAction<WalletState>>
  /** The provider's wallet lifecycle. `useWallet()` reads and calls it. */
  walletController: WalletConnectionController
  /** See `useWallet().restoredWallet`. */
  restoredWallet: WalletType | null
  /** Fully-resolved autoconnect options. `enabled` is `false` unless opted in. */
  autoConnect: Required<AutoConnectOptions>
  /** Shared query/cache store. All fetching hooks read and write through this. */
  queryStore: QueryStore
  /** Platform capabilities and environment detection. */
  platform: PlatformCapabilities
  /** Seconds a transaction built by the write hooks stays valid before it expires. */
  transactionTimeout: number
}

export interface UsePaymentsOptions {
  address?: string | null
  limit?: number
  order?: "asc" | "desc"
  cursor?: string
  /**
   * Maximum number of automatic retries on retriable failures (429, 5xx,
   * network errors). Default: 3. Set to 0 to disable.
   */
  maxRetries?: number
}

export interface UsePaymentsReturn {
  payments: NormalizedPayment[]
  loading: boolean
  error: StellarError | null
  /**
   * `true` when `error` is set but `payments` still holds data from a
   * previous successful fetch (stale-while-revalidate). `false` once a
   * fetch succeeds again, or when there is no data to be stale.
   */
  isStale: boolean
  refetch: () => void
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
}

/**
 * Options for `useStreamPayments`.
 */
export interface UseStreamPaymentsOptions {
  /** Defaults to the connected wallet address. */
  address?: string
  /** `"now"` streams only future payments; a cursor resumes from that point. Defaults to `"now"`. */
  cursor?: string | "now"
  /**
   * Maximum records held in memory, newest first. Older records are dropped
   * once the buffer is full — this hook is a live tail, not a history API.
   * Defaults to 50.
   */
  bufferSize?: number
  /** Set to false to open no connection at all. Defaults to true. */
  enabled?: boolean
}

/**
 * Return value of `useStreamPayments`.
 */
export interface UseStreamPaymentsReturn {
  /** Newest first, bounded by `bufferSize`. */
  payments: NormalizedPayment[]
  connected: boolean
  error: StellarError | null
  /** Last cursor seen, so a caller can persist and resume across sessions. */
  cursor: string | null
  /** Closes the current connection (if any) and opens a fresh one from `cursor`. */
  reconnect: () => void
  /** Empties the buffered `payments` list without closing the connection. */
  clear: () => void
}

/**
 * Options for fetching an account's transaction history.
 */
export interface UseTransactionHistoryOptions {
  address?: string | null // defaults to the connected wallet
  limit?: number // default 10
  order?: "asc" | "desc" // default "desc"
  cursor?: string
}

/**
 * A normalized transaction record for display or processing.
 */
export interface NormalizedTransaction {
  hash: string
  ledger: number
  createdAt: string
  sourceAccount: string
  fee: string
  operationCount: number
  successful: boolean
  memo?: string
  memoType?: string
}

export interface UseTransactionHistoryReturn {
  transactions: NormalizedTransaction[]
  loading: boolean
  error: StellarError | null
  refetch: () => void
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
}

export interface UsePaymentHistoryOptions {
  address?: string | null
  limit?: number
  order?: "asc" | "desc"
  cursor?: string
  /**
   * Maximum number of automatic retries on retriable failures (429, 5xx,
   * network errors), passed to the underlying `usePayments`. Default: 3. Set to 0 to disable.
   */
  maxRetries?: number
  direction?: "incoming" | "outgoing" | "all"
  asset?: Asset | "all"
  /**
   * Upper bound on how many Horizon pages are pulled while accumulating enough
   * matches to fill one filtered page. Defaults to 5.
   *
   * Filtering happens after Horizon returns a page, so a narrow filter over a
   * busy account can require several fetches to fill one page of results. This
   * caps that work; when the bound is reached `accumulationBoundHit` is `true`
   * and the page may be short of `limit`.
   */
  maxAccumulationPages?: number
}

export interface UsePaymentHistoryReturn {
  payments: NormalizedPayment[]
  loading: boolean
  error: StellarError | null
  refetch: () => void
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
  /**
   * `true` when `maxAccumulationPages` was reached before a full page of
   * matches was collected, so `payments` may be shorter than `limit` even
   * though more matches exist further back.
   */
  accumulationBoundHit: boolean
}

export interface FederationRecord {
  stellarAddress: string
  accountId: string
  memoType?: string
  memo?: string
}

export interface UseFederationLookupOptions {
  address?: string | null
}

export interface UseFederationLookupReturn {
  record: FederationRecord | null
  loading: boolean
  error: StellarError | null
  refetch: () => Promise<void>
}

export interface UseAccountExistsOptions {
  address?: string | null
}

export type AccountExistsReason = "exists" | "not_funded" | "invalid_format" | "idle"

export interface UseAccountExistsReturn {
  exists: boolean | null
  reason: AccountExistsReason
  loading: boolean
  error: StellarError | null
  refetch: () => void
}

/**
 * Represents an open order on the SDEX.
 */
export interface Offer {
  id: string
  seller: string
  selling: Asset
  buying: Asset
  amount: string
  price: string
  price_r: { n: number; d: number }
  lastModifiedLedger: number
  lastModifiedTime: string
}

export interface ManageOfferParams extends FeeOptions {
  selling: Asset
  buying: Asset
  amount: string
  price: string | { n: number; d: number }
  side?: "sell" | "buy"
}

export interface UseManageOfferReturn {
  createOffer: (o: ManageOfferParams) => Promise<TransactionResult | null>
  updateOffer: (offerId: string, o: ManageOfferParams) => Promise<TransactionResult | null>
  cancelOffer: (offerId: string, feeOptions?: FeeOptions) => Promise<TransactionResult | null>
  loading: boolean
  error: StellarError | null
  result: TransactionResult | null
  phase: SubmissionPhase
  reset: () => void
}

// ── Trades ─────────────────────────────────────────────────────────────────

/**
 * A normalized executed trade (fill) from Horizon's `/trades` endpoint.
 *
 * **Base/counter orientation:** when filtering by asset pair, `baseAsset` is
 * always the asset you passed as `baseAsset` in the hook options, regardless
 * of which orientation Horizon chose. The price rational is inverted when the
 * pair is flipped. When no asset pair filter is provided, Horizon's canonical
 * ordering is used unchanged.
 */
export interface NormalizedTrade {
  /** Horizon trade ID. */
  id: string
  /** ISO-8601 timestamp of the ledger close that included this trade. */
  ledgerCloseTime: string
  /**
   * Whether this was an orderbook trade or a liquidity-pool trade.
   * Inspect this field if you need to filter by trade type.
   */
  tradeType: "orderbook" | "liquidity_pool"
  /** Base asset in the normalized orientation. */
  baseAsset: Asset
  /** Amount of the base asset exchanged. */
  baseAmount: string
  /** Counter asset in the normalized orientation. */
  counterAsset: Asset
  /** Amount of the counter asset exchanged. */
  counterAmount: string
  /**
   * Exact price as a rational number: `counterAmount / baseAmount`.
   * No float arithmetic is used to produce this value.
   */
  priceR: { n: number; d: number }
  /**
   * Precise decimal string of the price, computed from the rational with
   * integer arithmetic only (7 decimal places, trailing zeros stripped).
   * Use for display only — do not feed back into arithmetic.
   */
  price: string
  /**
   * Which side the queried account was on, present only when the hook is
   * filtering by account (`address` option). `"sell"` means the account
   * was selling the base asset; `"buy"` means it was buying the base asset.
   */
  side?: "buy" | "sell"
  /**
   * Raw Horizon `base_is_seller` flag. `true` means the base-side account
   * was the seller. Available in all filter modes.
   */
  baseIsSeller: boolean
}

/**
 * Options for `useTrades`.
 *
 * At least one of `address` or `baseAsset` must be provided; the hook returns
 * an empty list (and does not call Horizon) when neither is set.
 */
export interface UseTradesOptions {
  /**
   * Stellar account address. When provided, only trades involving this
   * account are returned. Also used to derive `side` on each trade.
   * Defaults to the connected wallet address if omitted.
   */
  address?: string | null
  /**
   * The asset you want on the base side of every returned trade.
   * Must be paired with `counterAsset`. Together they filter to a specific
   * orderbook and also define the normalized orientation rule.
   */
  baseAsset?: Asset | null
  /**
   * The asset you want on the counter side of every returned trade.
   * Must be paired with `baseAsset`.
   */
  counterAsset?: Asset | null
  /** Number of trades per page (default 10). */
  limit?: number
  /** Sort order (default `"desc"` — most recent first). */
  order?: "asc" | "desc"
}

/** Return value from `useTrades`. */
export interface UseTradesReturn {
  trades: NormalizedTrade[]
  loading: boolean
  error: StellarError | null
  /** `true` when a next page is available. */
  hasNext: boolean
  /** `true` when a previous page is available. */
  hasPrev: boolean
  /** Load the next page of trades. */
  fetchNext: () => Promise<void>
  /** Load the previous page of trades. */
  fetchPrev: () => Promise<void>
  /** Re-fetch the current page from Horizon. */
  refetch: () => void
}

// ── Token ─────────────────────────────────────────────────────────────────

/** A SEP-41 token amount, raw and formatted. */
export interface TokenBalance {
  /** In the token's smallest unit. */
  raw: bigint
  /** Formatted with the token's decimals, with every decimal place kept. No floating point. */
  formatted: string
}

/** A SEP-41 token's name, symbol and decimals. */
export interface TokenMetadata {
  name: string
  symbol: string
  decimals: number
}

export interface UseTokenOptions {
  /** The SEP-41 token contract (a `C...` address). */
  contractId: string
  /** Whose balance to read. Defaults to the connected wallet. */
  address?: string | null
  /** How long the balance stays fresh, in ms. Name, symbol and decimals are kept longer. */
  staleTime?: number
  /** Set to `false` to skip loading. Default `true`. */
  enabled?: boolean
}

export interface UseTokenReturn {
  /** `null` until both the balance and the decimals have loaded. */
  balance: TokenBalance | null
  metadata: TokenMetadata | null
  loading: boolean
  error: StellarError | null
  /** Reloads the balance and the metadata. */
  refetch: () => void
  /**
   * Transfers a decimal `amount` (for example `"10.5"`) from the connected
   * account to `to`, then refreshes both balances.
   */
  transfer: (to: string, amount: string) => Promise<{ hash: string }>
  /**
   * Lets `spender` transfer up to a decimal `amount` from the connected account.
   * The approval lapses at `expirationLedger`, by default about one day from now.
   */
  approve: (
    spender: string,
    amount: string,
    options?: { expirationLedger?: number }
  ) => Promise<{ hash: string }>
  /** Reads how much `spender` may still transfer from `owner` (default: the connected account). */
  allowance: (spender: string, owner?: string) => Promise<TokenBalance>
}

// ── Trade aggregations ─────────────────────────────────────────────────────

/** A bucket size Horizon's `/trade_aggregations` accepts, in seconds. */
export type TradeAggregationResolution = 60 | 300 | 900 | 3600 | 86400 | 604800

/** One OHLCV bucket. Prices are counter asset per base asset. Every number is a string. */
export interface TradeAggregation {
  /** Start of the bucket, ISO 8601. */
  timestamp: string
  open: string
  high: string
  low: string
  close: string
  /** Volume-weighted average price. */
  average: string
  /** Base asset traded in the bucket. */
  baseVolume: string
  /** Counter asset traded in the bucket. */
  counterVolume: string
  tradeCount: number
}

export interface UseTradeAggregationsOptions {
  baseAsset: Asset
  counterAsset: Asset
  resolution: TradeAggregationResolution
  /** Rounded down to the start of its bucket. */
  start: Date | string | number
  /** Rounded up to the end of its bucket, so the bucket in progress is included. */
  end: Date | string | number
  /** Set to `false` to skip loading. Default `true`. */
  enabled?: boolean
}

export interface UseTradeAggregationsReturn {
  /** Oldest first. Periods with no trades have no bucket. */
  data: TradeAggregation[] | null
  loading: boolean
  error: StellarError | null
  refetch: () => void
}

// ── Restored types ─────────────────────────────────────────────────────────
// Dropped by a bad merge while `src/index.ts` still exported them.

/**
 * A currency supported by an anchor.
 */
export interface AnchorCurrency {
  code: string
  issuer: string | null
  name?: string
  desc?: string
  image?: string
  isAssetAnchored?: boolean
}

/**
 * Structured information about a Stellar anchor from its stellar.toml (SEP-1).
 */
export interface AnchorInfo {
  homeDomain: string
  /** SEP-10 challenge signer. Required before any SEP-10 flow. */
  signingKey: string | null
  /** SEP-10 endpoint. */
  webAuthEndpoint: string | null
  /** SEP-6 deposit/withdraw. */
  transferServer: string | null
  /** SEP-24 interactive deposit/withdraw. */
  transferServerSep24: string | null
  /** SEP-12 customer (KYC) server. */
  kycServer: string | null
  /** SEP-38 quote server (`ANCHOR_QUOTE_SERVER`). */
  quoteServer: string | null
  currencies: AnchorCurrency[]
  /** The raw parsed document, for fields this interface does not model. */
  raw: Record<string, unknown>
}

/**
 * Options for `useAnchor`.
 */
export interface UseAnchorOptions {
  homeDomain?: string | null
  /** Defaults to `true`; set `false` to fetch manually via `refetch()`. */
  autoFetch?: boolean
}

/**
 * Return value from `useAnchor`.
 */
export interface UseAnchorReturn {
  anchor: AnchorInfo | null
  loading: boolean
  error: StellarError | null
  refetch: () => void
}

/**
 * The network a wallet reports it is currently on.
 *
 * `"custom"` means the wallet reported a passphrase this library ships no
 * configuration for — a private or standalone network. It is a value, not an
 * error: the wallet is simply somewhere the app does not recognise, which
 * `isNetworkMismatch` reports as a mismatch.
 */
export type WalletNetworkId = StellarNetwork

/**
 * The subset of the SDK's `contract.Spec` this library uses.
 *
 * Declared structurally so consumers are not forced to line up SDK instance
 * types across package boundaries.
 */
export interface ContractSpecLike {
  funcArgsToScVals: (name: string, args: object) => unknown[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  funcResToNative: (name: string, val: any) => any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getFunc: (name: string) => any
}

/**
 * One event emitted by a Soroban contract — the on-chain equivalent of a log
 * line, with structured topics and a data payload.
 */
export interface ContractEvent {
  id: string
  contractId: string
  ledger: number
  ledgerClosedAt: string
  /** Decoded with `scValToNative`. */
  topics: unknown[]
  value: unknown
  /** Raw XDR, for consumers that need it or when decoding failed. */
  raw: { topics: string[]; value: string }
  /** `true` when this event's topics or value could not be decoded. */
  decodeFailed?: boolean
  /**
   * For a Stellar Asset Contract `transfer` or `mint` whose data carries a
   * numeric `to_muxed_id` (CAP-67, CAP-84): the muxed address the payment was
   * sent to. The `to` topic stays the underlying account or contract, so this
   * is a `W...` address for a contract recipient and an `M...` address for an
   * account. Absent for every other event.
   */
  muxedTo?: { address: string; id: string }
}

/**
 * Options for `useContractEvents`.
 */
export interface UseContractEventsOptions {
  /** Contracts to watch. An inline array literal is safe — see the hook docs. */
  contractIds: string[]
  /** Topic filter, per the RPC's matching rules. */
  topics?: string[][]
  /**
   * Ledger to start from. Defaults to the RPC's latest ledger, so a fresh
   * subscription reports only what happens from now on.
   *
   * RPC providers retain a limited ledger window — typically around 24 hours.
   * A `startLedger` older than that window is an error, not an empty result.
   */
  startLedger?: number
  /** Poll interval in ms (default 5000). There is no streaming endpoint. */
  interval?: number
  /** Maximum events kept in memory (default 200). Oldest are dropped first. */
  bufferSize?: number
  enabled?: boolean
}

export interface UseContractEventsReturn {
  events: ContractEvent[]
  latestLedger: number | null
  loading: boolean
  error: StellarError | null
  clear: () => void
}

/**
 * A single conversion route returned by `usePaymentPaths`.
 */
export interface PaymentPath {
  /** Intermediate hops. Empty means a direct market exists. */
  path: Asset[]
  /** What leaves the sender's account on this route. */
  sourceAmount: string
  /** What arrives at the destination on this route. */
  destinationAmount: string
  /** `destinationAmount / sourceAmount`, as a precise decimal string. */
  rate: string
}

/**
 * Options for `usePaymentPaths`.
 *
 * The mode decides which amount you must supply: `strictSend` pins what you
 * send, `strictReceive` pins what the recipient gets.
 */
export type UsePaymentPathsOptions =
  | {
      mode: "strictSend"
      sourceAsset: Asset
      /** Required in `strictSend` mode — exactly what leaves your account. */
      sourceAmount: string
      destinationAsset: Asset
      destinationAmount?: never
      /**
       * Optional: restrict results to assets this account can actually
       * receive, which is usually what a UI wants.
       */
      destinationAddress?: string
      sourceAddress?: never
      enabled?: boolean
      /** Re-fetch on an interval. Quotes go stale in seconds. */
      watch?: boolean
      /** Polling interval in ms when `watch` is true (default 10000). */
      interval?: number
    }
  | {
      mode: "strictReceive"
      sourceAsset: Asset
      sourceAmount?: never
      destinationAsset: Asset
      /** Required in `strictReceive` mode — exactly what must arrive. */
      destinationAmount: string
      destinationAddress?: never
      /**
       * Optional: restrict results to assets this account actually holds, so
       * every quote is one the sender can pay with.
       */
      sourceAddress?: string
      enabled?: boolean
      /** Re-fetch on an interval. Quotes go stale in seconds. */
      watch?: boolean
      /** Polling interval in ms when `watch` is true (default 10000). */
      interval?: number
    }

export interface UsePaymentPathsReturn {
  /** Candidate routes, best rate first. Empty means no route exists. */
  paths: PaymentPath[]
  loading: boolean
  error: StellarError | null
  /** When the current `paths` were fetched. Quotes go stale in seconds. */
  lastUpdated: Date | null
  refetch: () => void
}

/**
 * Options for `usePathPayment`.
 *
 * `mode` discriminates which amount is pinned and which slippage bound is
 * required. Both bounds are required — there is no permissive default.
 */
export type PathPaymentOptions = FeeOptions &
  (
    | {
        mode: "strictSend"
        destination: string
        sendAsset: Asset
        /** Exactly what leaves your account. */
        sendAmount: string
        destAsset: Asset
        /** Required — the least the recipient will accept. Your slippage bound. */
        destMin: string
        /** Intermediate hops from `usePaymentPaths`. Empty means direct. */
        path?: Asset[]
        memo?: MemoInput
        sendMax?: never
        destAmount?: never
      }
    | {
        mode: "strictReceive"
        destination: string
        sendAsset: Asset
        /** Required — the most you will spend. Your slippage bound. */
        sendMax: string
        destAsset: Asset
        /** Exactly what arrives at the destination. */
        destAmount: string
        /** Intermediate hops from `usePaymentPaths`. Empty means direct. */
        path?: Asset[]
        memo?: MemoInput
        sendAmount?: never
        destMin?: never
      }
  )

export interface UsePathPaymentReturn {
  pathPayment: (options: PathPaymentOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}

// ── SEP-38 quotes ──────────────────────────────────────────────────────────

/** The SEP that will use the quote. */
export type Sep38Context = "sep6" | "sep24" | "sep31"

/** `indicative` is an estimate (`GET /price`); `firm` is a binding quote (`POST /quote`). */
export type Sep38QuoteType = "indicative" | "firm"

export interface Sep38Fee {
  total: string
  asset: string
  details?: { name: string; amount: string; description?: string }[]
}

/**
 * A price from an anchor's SEP-38 quote server. Amounts and prices are
 * strings, exactly as the anchor sent them.
 */
export interface Sep38Quote {
  type: Sep38QuoteType
  /** The firm quote's id, to pass to the SEP-6/24/31 transaction. `null` for an indicative price. */
  id: string | null
  price: string
  totalPrice: string
  sellAsset: string
  sellAmount: string
  buyAsset: string
  buyAmount: string
  fee: Sep38Fee | null
  /** When a firm quote stops being honoured. `null` for an indicative price. */
  expiresAt: Date | null
}

/**
 * A SEP-38 price request. Assets use SEP-38's identifier format, e.g.
 * `"stellar:USDC:G..."` or `"iso4217:USD"`. Pass exactly one of `sellAmount`
 * and `buyAmount`.
 */
export interface Sep38QuoteRequest {
  sellAsset: string
  buyAsset: string
  sellAmount?: string
  buyAmount?: string
  /** Defaults to `"sep6"`. */
  context?: Sep38Context
  sellDeliveryMethod?: string
  buyDeliveryMethod?: string
  countryCode?: string
  /** Firm quotes only: the earliest expiry you are asking the anchor for. */
  expireAfter?: Date
}

export interface UseSep38QuoteOptions extends Sep38QuoteRequest {
  /** The anchor's home domain, e.g. `"testanchor.stellar.org"`. */
  homeDomain?: string | null
  /** Defaults to `"indicative"`. */
  type?: Sep38QuoteType
  /** SEP-10 JWT. Required for a firm quote. */
  token?: string | null
  /** Set `false` to skip the request. Defaults to `true`. */
  enabled?: boolean
  /** Indicative prices only: how long (ms) a price is reused. */
  staleTime?: number
}

export interface UseSep38QuoteReturn {
  quote: Sep38Quote | null
  expiresAt: Date | null
  /** `true` once a firm quote's `expiresAt` has passed. A new quote is not requested automatically. */
  expired: boolean
  loading: boolean
  error: StellarError | null
  /** Requests a new price or firm quote. */
  refetch: () => void
}

// ── SEP-12 customers ───────────────────────────────────────────────────────

/** The customer's KYC status with the anchor. */
export type Sep12Status = "ACCEPTED" | "PROCESSING" | "NEEDS_INFO" | "REJECTED"

export type Sep12FieldType = "string" | "binary" | "number" | "date"

/** A field the anchor asks for, so an app can build its form from it. */
export interface Sep12FieldDescription {
  type: Sep12FieldType
  description: string
  choices?: string[]
  optional: boolean
}

export type Sep12ProvidedFieldStatus =
  "ACCEPTED" | "PROCESSING" | "REJECTED" | "VERIFICATION_REQUIRED"

/** A field already submitted. The value itself is never returned. */
export interface Sep12ProvidedField extends Sep12FieldDescription {
  status?: Sep12ProvidedFieldStatus
  error?: string
}

export interface Sep12Customer {
  id: string | null
  status: Sep12Status
  /** Fields the anchor still needs. */
  fields: Record<string, Sep12FieldDescription>
  /** Fields already submitted, with their review status. */
  providedFields: Record<string, Sep12ProvidedField>
  message: string | null
}

/** Identifies the customer on the anchor. The SEP-10 token's account is used when `account` is omitted. */
export interface Sep12CustomerQuery {
  id?: string
  account?: string
  memo?: string
  /** The customer type the anchor defines, e.g. `"sep6-deposit"`. */
  type?: string
  lang?: string
}

/** A text value, or a file (`Blob`/`File`) that is sent as multipart. */
export type Sep12FieldValue = string | Blob

export interface UseSep12Options extends Omit<Sep12CustomerQuery, "id"> {
  /** The anchor's home domain, e.g. `"testanchor.stellar.org"`. */
  homeDomain?: string | null
  /** SEP-10 JWT for the anchor. */
  token?: string | null
  /** Fetch the status when the anchor and token are ready. Defaults to `true`. */
  autoFetch?: boolean
}

export interface UseSep12Return {
  customer: Sep12Customer | null
  status: Sep12Status | null
  fields: Record<string, Sep12FieldDescription>
  providedFields: Record<string, Sep12ProvidedField>
  loading: boolean
  submitting: boolean
  error: StellarError | null
  refetch: () => Promise<void>
  /** Sends fields to the anchor, then reloads the status. Resolves to the customer id. */
  submit: (fields: Record<string, Sep12FieldValue>) => Promise<string>
  /** Deletes the customer's data on the anchor. */
  remove: () => Promise<void>
}

// ── Operations ─────────────────────────────────────────────────────────────

/** The raw Horizon operation record, kept on every normalized operation. */
export interface RawOperationRecord {
  id: string
  paging_token: string
  type: string
  source_account: string
  created_at: string
  transaction_hash: string
  transaction_successful: boolean
  [field: string]: unknown
}

/** Fields every normalized operation carries, whatever its type. */
export interface OperationBase {
  id: string
  pagingToken: string
  txHash: string
  /** The account the operation ran as. */
  sourceAccount: string
  createdAt: string
  /** `false` when the transaction holding the operation failed. */
  successful: boolean
  /** The record exactly as Horizon returned it. */
  raw: RawOperationRecord
}

export interface PaymentOperation extends OperationBase {
  type: "payment"
  from: string
  to: string
  amount: string
  asset: Asset
}

export interface CreateAccountOperation extends OperationBase {
  type: "create_account"
  funder: string
  account: string
  startingBalance: string
}

export interface AccountMergeOperation extends OperationBase {
  type: "account_merge"
  /** The account that received the remaining XLM. */
  into: string
}

export interface PathPaymentOperation extends OperationBase {
  type: "path_payment_strict_receive" | "path_payment_strict_send"
  from: string
  to: string
  /** Amount the destination received. */
  amount: string
  /** Asset the destination received. */
  asset: Asset
  /** Amount the sender spent. */
  sourceAmount: string
  /** Asset the sender spent. */
  sourceAsset: Asset
}

export interface ChangeTrustOperation extends OperationBase {
  type: "change_trust"
  trustor: string
  /** The trusted asset, or `"liquidity_pool_shares"` for a pool share trustline. */
  asset: Asset
  /** Set for a pool share trustline. */
  liquidityPoolId?: string
  limit: string
  /** `true` when the limit is zero, which removes the trustline. */
  removed: boolean
}

export interface OfferOperation extends OperationBase {
  type: "manage_sell_offer" | "manage_buy_offer" | "create_passive_sell_offer"
  offerId: string
  amount: string
  price: string
  selling: Asset
  buying: Asset
}

export interface SetOptionsOperation extends OperationBase {
  type: "set_options"
  homeDomain?: string
  masterKeyWeight?: number
  thresholds?: { low?: number; medium?: number; high?: number }
  /** A signer added, changed or removed (weight 0). */
  signer?: { key: string; weight: number }
  setFlags: string[]
  clearFlags: string[]
}

export interface ContractCallOperation extends OperationBase {
  type: "invoke_host_function"
  /** The host function Horizon reports, such as an invoke or a deploy. */
  function: string
  /** The contract called, when Horizon reports one. */
  contractId: string | null
  /** Call arguments as Horizon returns them: base64 XDR values with their type. */
  parameters: { type: string; value: string }[]
  /** Asset movements the call caused, as Horizon returns them. */
  balanceChanges: unknown[]
}

/** Any operation type this library does not normalize yet. Read `raw` for its fields. */
export interface UnknownOperation extends OperationBase {
  type: "unknown"
  /** The Horizon operation type, such as `"bump_sequence"`. */
  rawType: string
}

/** An account's activity, one entry per operation, discriminated by `type`. */
export type NormalizedOperation =
  | PaymentOperation
  | CreateAccountOperation
  | AccountMergeOperation
  | PathPaymentOperation
  | ChangeTrustOperation
  | OfferOperation
  | SetOptionsOperation
  | ContractCallOperation
  | UnknownOperation

export interface UseOperationsOptions {
  /** Account whose operations to list. Defaults to the connected wallet. */
  address?: string | null
  /** List the operations of one transaction instead. Wins over `address`. */
  transactionHash?: string | null
  limit?: number
  order?: "asc" | "desc"
  cursor?: string
  /**
   * Maximum number of automatic retries on retriable failures (429, 5xx,
   * network errors). Default: 3. Set to 0 to disable.
   */
  maxRetries?: number
}

export interface UseOperationsReturn {
  operations: NormalizedOperation[]
  loading: boolean
  error: StellarError | null
  /** `true` when `error` is set but `operations` still holds an earlier page. */
  isStale: boolean
  refetch: () => void
  fetchNext: () => Promise<void>
  fetchPrev: () => Promise<void>
  hasNext: boolean
  hasPrev: boolean
}

// ── Claimable balances (write) ─────────────────────────────────────────────

/**
 * When a claimant may claim the balance.
 *
 * - `unconditional`: at any time.
 * - `before`: until this date. It must be in the future.
 * - `after`: from this date on.
 */
export type ClaimCondition =
  | { type: "unconditional" }
  | { type: "before"; date: Date | string }
  | { type: "after"; date: Date | string }

export interface CreateClaimableBalanceClaimant {
  /** A `G...` account. It does not have to exist yet. */
  destination: string
  /** Defaults to `{ type: "unconditional" }`. */
  condition?: ClaimCondition
}

export interface CreateClaimableBalanceOptions extends FeeOptions {
  asset: Asset
  amount: string
  /** One to ten claimants. */
  claimants: CreateClaimableBalanceClaimant[]
}

export interface CreateClaimableBalanceResult extends TransactionResult {
  /** The new balance's ID, as Horizon reports it. Pass it to `useClaimableBalance`. */
  balanceId: string
}

export interface UseCreateClaimableBalanceReturn {
  createClaimableBalance: (
    options: CreateClaimableBalanceOptions
  ) => Promise<CreateClaimableBalanceResult>
  loading: boolean
  error: StellarError | null
  result: CreateClaimableBalanceResult | TransactionResult | null
  phase: SubmissionPhase
  reset: () => void
}

// ── Account merge ──────────────────────────────────────────────────────────

/** Something on the account that has to go before it can be merged. */
export type AccountMergeBlocker =
  | { kind: "trustline"; asset: Asset; liquidityPoolId?: string; balance: string }
  | { kind: "offers"; count: number }
  | { kind: "data_entry"; name: string }
  | { kind: "signer"; key: string }
  | { kind: "sponsoring"; count: number }

export interface AccountMergeOptions extends FeeOptions {
  /** The existing account that receives the remaining XLM. */
  destination: string
}

export interface AccountMergeResult extends TransactionResult {
  /**
   * The account that was closed, on success. The wallet is still connected to
   * this address, but it no longer exists on the ledger.
   */
  closedAccount: string | null
}

export interface UseAccountMergeReturn {
  merge: (options: AccountMergeOptions) => Promise<AccountMergeResult>
  loading: boolean
  error: StellarError | null
  result: AccountMergeResult | TransactionResult | null
  /**
   * The connected account the last merge closed, or `null`. When it is set,
   * tell the user and offer to disconnect: the wallet stays connected.
   */
  closedAccount: string | null
  phase: SubmissionPhase
  reset: () => void
}

// ── Wallet picker ──────────────────────────────────────────────────────────

export type WalletAvailability = "checking" | "available" | "unavailable"

export interface AvailableWallet {
  type: WalletType
  name: string
  status: WalletAvailability
}

export interface UseAvailableWalletsOptions {
  /** Milliseconds each wallet has to answer before it counts as unavailable. Default 3000. */
  timeout?: number
}

export interface UseAvailableWalletsReturn {
  /** Every wallet for this platform, in registration order. Empty on the server. */
  wallets: AvailableWallet[]
  /** `true` while any wallet is still being checked. */
  checking: boolean
  /** Checks every wallet again. */
  refresh: () => void
}

/**
 * Options for wrapping a signed transaction in a fee-bump transaction.
 *
 * `fee` / `feeMultiplier` set the new fee **rate**, in stroops per operation,
 * the same way they do for every other write hook. The connected wallet pays.
 */
export interface FeeBumpOptions extends FeeOptions {
  /** The already signed inner transaction, as base64 envelope XDR. */
  innerXdr: string
}

/** Result of a submitted fee-bump transaction. */
export interface FeeBumpResult {
  /** Hash of the outer fee-bump transaction. This is the one Horizon indexes. */
  hash: string
  /** Hash of the wrapped inner transaction. It does not change when wrapped. */
  innerHash: string
  status: TransactionStatus
}

export interface UseFeeBumpReturn {
  feeBump: (options: FeeBumpOptions) => Promise<FeeBumpResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: FeeBumpResult | null
  reset: () => void
}

/**
 * Options for writing one account data entry. `value: null` removes the entry.
 * Names and values are limited to 64 bytes each (bytes, not characters).
 */
export interface ManageDataOptions extends FeeOptions {
  name: string
  /** UTF-8 text. `null` removes the entry. */
  value: string | null
}

export interface UseManageDataReturn {
  /** Creates or updates the entry `name` on the connected account. */
  setData: (name: string, value: string, fee?: FeeOptions) => Promise<TransactionResult>
  /** Deletes the entry `name` from the connected account. */
  removeData: (name: string, fee?: FeeOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}

/**
 * Options for sending several operations in one transaction. `fee` and
 * `feeMultiplier` set the rate per operation, so the total grows with the list.
 */
export interface SubmitOperationsOptions extends FeeOptions {
  /** 1 to 100 operations built with the SDK's `Operation`, applied in order. */
  operations: xdr.Operation[]
  memo?: MemoInput
}

/** A failed batch. The extra fields are set when one operation caused the failure. */
export type SubmitOperationsError = StellarError & {
  /** Position in `operations`, from 0, of the first operation that failed. */
  operationIndex?: number
  /** Horizon's result code for it, such as `"op_underfunded"`. */
  operationCode?: string
}

/** Return value from the `useSubmitOperations` hook. */
export interface UseSubmitOperationsReturn {
  submit: (options: SubmitOperationsOptions) => Promise<TransactionResult>
  loading: boolean
  phase: SubmissionPhase
  error: SubmitOperationsError | null
  result: TransactionResult | null
  reset: () => void
}

/**
 * Options for claiming one or more claimable balances in one transaction.
 * `balanceId` is the 72-character hex id `useClaimableBalance` returns. A
 * list holds at most 100 ids, the protocol's operation limit.
 */
export interface ClaimClaimableBalanceOptions extends FeeOptions {
  balanceId: string | string[]
}

/** Return value from the `useClaimClaimableBalance` hook. */
export interface UseClaimClaimableBalanceReturn {
  claim: (options: ClaimClaimableBalanceOptions) => Promise<TransactionResult | null>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}

/**
 * What kind of recipient a string is.
 *
 * - `account`: a G... account address
 * - `muxed`: an M... muxed address (an account plus a numeric id)
 * - `federated`: a `name*domain` federation address (SEP-2)
 * - `contract`: a C... contract address, which a classic payment cannot reach
 * - `invalid`: none of the above
 */
export type RecipientKind = "account" | "muxed" | "federated" | "contract" | "invalid"

/** A recipient resolved to what `useSendPayment` needs. */
export interface ResolvedRecipient {
  /** The text that was resolved, trimmed. */
  input: string
  kind: Exclude<RecipientKind, "contract" | "invalid">
  /** Pass this as `to`. A G... or M... address. */
  destination: string
  /** The G... account behind the destination. */
  accountId: string
  /**
   * The memo a federation server asked for, in the form `send({ memo })`
   * takes. Omitting it can leave the payment uncredited.
   */
  memo?: MemoInput
  /** Whether `accountId` exists on the current network. */
  exists: boolean
}

export interface UseResolveRecipientOptions {
  /** What the user typed or pasted. */
  input?: string | null
  /** Milliseconds to wait after the last change before resolving. Default 300. */
  debounceMs?: number
}

export interface UseResolveRecipientReturn {
  recipient: ResolvedRecipient | null
  /** Detected from the current input, without waiting for the network. */
  kind: RecipientKind | null
  loading: boolean
  error: StellarError | null
}

/**
 * A signer to add, update or remove. `key` is a `G...` public key, a `T...`
 * pre-authorized transaction hash or an `X...` SHA-256 hash. A `weight` of 0
 * removes the signer.
 */
export interface SignerChange {
  key: string
  weight: number
}

/** Options for changing an account's signers, thresholds and home domain. */
export interface SetOptionsOptions extends FeeOptions {
  /** Signers to add, update or remove, one operation each. */
  signers?: SignerChange[]
  /** The weight of the account's own key, 0–255. 0 disables the master key. */
  masterWeight?: number
  /** The weight each operation category needs, 0–255. */
  thresholds?: { low?: number; medium?: number; high?: number }
  /** Up to 32 characters. An empty string clears it. */
  homeDomain?: string
  /**
   * Submits a change that leaves the account unable to reach its high
   * threshold. Such an account can never change its signers again. Only set
   * this when that is what you want.
   */
  allowLockout?: boolean
}

/** Return value from the `useSetOptions` hook. */
export interface UseSetOptionsReturn {
  setOptions: (options: SetOptionsOptions) => Promise<TransactionResult | null>
  loading: boolean
  phase: SubmissionPhase
  error: StellarError | null
  result: TransactionResult | null
  reset: () => void
}

/** A SEP-53 signed message. `signature` is always base64. */
export interface SignedMessage {
  message: string
  address: string
  signature: string
}

/** Return value from the `useSignMessage` hook. */
export interface UseSignMessageReturn {
  signMessage: (message: string) => Promise<SignedMessage | null>
  loading: boolean
  error: StellarError | null
  result: SignedMessage | null
  reset: () => void
}
