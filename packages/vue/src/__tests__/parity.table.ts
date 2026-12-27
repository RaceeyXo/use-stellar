// packages/vue/src/__tests__/parity.table.ts
//
// One row per React/Vue pair. `vue.contract.test.ts` runs every row against the
// same mocked SDK boundary (Horizon and Soroban RPC) in each framework, and
// asserts that both make the same requests, use the same cache key, map the
// same data, and report the same error `code` for 404, 429 and 500.
//
// Every composable `@use-stellar/vue` exports needs a row here (or an entry in
// `VUE_ONLY` with the reason it has no React twin): the contract test fails
// otherwise, so a new composable cannot ship without a parity check.

import {
  Account,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  WebAuth,
  xdr,
} from "@stellar/stellar-sdk"

/** A hook or composable, loosely typed: the table must not widen Vue's build root to core's sources. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyFn = (...args: any[]) => any

/** What a row reads back from either framework, already unwrapped from refs. */
export interface ParitySnapshot {
  data: unknown
  error: unknown
  loading: boolean
}

/**
 * Successful SDK responses, keyed by the method that ends a request: a Horizon
 * call-builder chain (`liquidityPools`, `payments`, …, resolved by `.call()`),
 * or a direct server method (`loadAccount`, `simulateTransaction`, …). Error
 * scenarios reject every one of them with the scenario's HTTP status instead.
 * A value may be a function of the call's arguments: it throws to reject, and
 * returns `undefined` to fall back to the method's usual success value.
 */
export type MockResponses = Record<string, unknown>

export interface ParityRow {
  /** The exported Vue composable. */
  vue: string
  /** The React hook it mirrors, as exported from `packages/core/src/hooks/<react>.ts`. */
  react: string
  /**
   * The React hook must finish loading what the action depends on before the action
   * runs (a hook that reads an anchor first, say). The harness lets React settle, and
   * flush its state, before it calls `run`. Vue is not held back.
   */
  loadFirst?: boolean
  /** The hook's file name under `packages/core/src/hooks/`, when it differs from the export name. */
  reactFile?: string
  /** Shared input, mapped onto each framework's signature by `callReact` / `callVue`. */
  args: Record<string, unknown>
  mockResponses: MockResponses
  /** Restrict error scenarios when the React hook cannot turn off retries. */
  errorStatuses?: readonly number[]
  /** The cache key both frameworks must use, for queries. Actions have none. */
  queryKey?: (network: {
    horizonUrl: string
    sorobanUrl?: string
    network: string
  }) => readonly unknown[]
  /** Calls the React hook (inside `renderHook`) and projects its state. */
  callReact: (
    hook: AnyFn,
    args: Record<string, unknown>
  ) => ParitySnapshot & { run?: () => Promise<unknown> }
  /** Calls the Vue composable (inside a harness scope) and returns a projector. */
  callVue: (
    composable: AnyFn,
    args: Record<string, unknown>
  ) => { read: () => ParitySnapshot; run?: () => Promise<unknown> }
}

const ACCOUNT = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const OTHER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const FEDERATION_ADDRESS = "alice*testnet.example.org"
const POOL_ID = "dd7b1ab831c273310ddbec6f97870aa83c2fbd78ce22aded37ecbf4f3380fac7"
const CONTRACT_ID = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR"
const USDC = { code: "USDC", issuer: OTHER }
const CONTRACT_DATA_KEY = xdr.ScVal.scvSymbol("COUNTER")

const ANCHOR_DOMAIN = "anchor.example.org"
const ANCHOR_SIGNER = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 7))
const ANCHOR_TOML = {
  SIGNING_KEY: ANCHOR_SIGNER.publicKey(),
  WEB_AUTH_ENDPOINT: `https://${ANCHOR_DOMAIN}/auth`,
  TRANSFER_SERVER_SEP0024: `https://${ANCHOR_DOMAIN}/sep24`,
}
const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015"
/** A JWT whose `exp` is far in the future: only its payload is ever read. */
const ANCHOR_JWT = [
  Buffer.from('{"alg":"none"}').toString("base64url"),
  Buffer.from(JSON.stringify({ sub: ACCOUNT, exp: 4_102_444_800 })).toString("base64url"),
  "signature",
].join(".")

const FEE_BUMP_INNER_XDR = (() => {
  const source = ANCHOR_SIGNER.publicKey()
  const tx = new TransactionBuilder(new Account(source, "1"), {
    fee: "100",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.payment({ destination: OTHER, asset: Asset.native(), amount: "1" }))
    .setTimeout(300)
    .build()
  tx.sign(ANCHOR_SIGNER)
  return tx.toXdr()
})()

/** The signer every write row uses; the contract test connects it on both sides. */
export const PARITY_WALLET_ADDRESS = ACCOUNT

/** The account record `loadAccount` returns: enough for both the balance mapping and a TransactionBuilder. */
export const ACCOUNT_RECORD = {
  id: ACCOUNT,
  account_id: ACCOUNT,
  sequence: "100",
  subentry_count: 0,
  thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  signers: [],
  balances: [
    { asset_type: "native", balance: "100.0000000" },
    {
      asset_type: "credit_alphanum4",
      asset_code: "USDC",
      asset_issuer: OTHER,
      balance: "5.0000000",
    },
    // Pool share trustline for the liquidity-pool deposit row: the deposit is
    // refused before signing without it (#701).
    {
      asset_type: "liquidity_pool_shares",
      liquidity_pool_id: POOL_ID,
      balance: "10.0000000",
    },
  ],
}

const SUBMITTED = { successful: true, hash: "parity-hash" }

const unwrap = (value: unknown): unknown =>
  value && typeof value === "object" && "value" in (value as object)
    ? (value as { value: unknown }).value
    : value

/** Projects a Vue return object field by field. */
const vueRead = (state: Record<string, unknown>, dataKey: string) => (): ParitySnapshot => ({
  data: unwrap(state[dataKey]),
  error: unwrap(state.error),
  loading: Boolean(unwrap(state.loading)),
})

/** Rows for the write composables differ only by the action they call. */
function actionRow(
  vue: string,
  react: string,
  method: string,
  args: Record<string, unknown>,
  mockResponses: MockResponses = {}
): ParityRow {
  return {
    vue,
    react,
    args,
    mockResponses: {
      loadAccount: ACCOUNT_RECORD,
      fetchBaseFee: 100,
      submitTransaction: SUBMITTED,
      ...mockResponses,
    },
    callReact: (hook, input) => {
      const state = hook()
      return {
        data: state.result,
        error: state.error,
        loading: state.loading,
        run: () => state[method](input),
      }
    },
    callVue: (composable, input) => {
      const state = composable()
      return { read: vueRead(state, "result"), run: () => state[method](input) }
    },
  }
}

export const PARITY_TABLE: ParityRow[] = [
  {
    vue: "useOperations",
    react: "useOperations",
    args: { address: ACCOUNT, limit: 5, order: "desc", maxRetries: 0 },
    mockResponses: {
      operations: {
        records: [
          {
            id: "11",
            paging_token: "11",
            type: "payment",
            type_i: 1,
            source_account: OTHER,
            created_at: "2026-01-01T00:00:00Z",
            transaction_hash: "aa",
            transaction_successful: true,
            from: OTHER,
            to: ACCOUNT,
            asset_type: "native",
            amount: "1.0000000",
          },
        ],
      },
    },
    queryKey: n => ["operations", n.horizonUrl, n.network, "account", ACCOUNT, 5, "desc", ""],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.operations, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "operations") }),
  },
  {
    vue: "useContractData",
    react: "useContractData",
    args: { contractId: CONTRACT_ID, key: CONTRACT_DATA_KEY, maxRetries: 0 },
    mockResponses: {
      getLedgerEntries: {
        latestLedger: 1000,
        entries: [
          {
            lastModifiedLedgerSeq: 900,
            liveUntilLedgerSeq: 5000,
            val: { type: "contractData", contractData: { val: xdr.ScVal.scvU32(7) } },
          },
        ],
      },
    },
    queryKey: n => [
      "contractData",
      n.sorobanUrl ?? null,
      n.network,
      CONTRACT_ID,
      CONTRACT_DATA_KEY.toXdr("base64"),
      "persistent",
    ],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.data, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "data") }),
  },
  {
    vue: "useResolveRecipient",
    react: "useResolveRecipient",
    // No debounce, so both settle without waiting out the 300 ms default.
    args: { input: OTHER, debounceMs: 0 },
    mockResponses: {},
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.recipient, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "recipient") }),
  },
  {
    vue: "useBalance",
    react: "useBalance",
    args: { address: ACCOUNT, maxRetries: 0 },
    mockResponses: { loadAccount: ACCOUNT_RECORD },
    queryKey: n => ["account", n.horizonUrl, n.network, ACCOUNT],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.balances, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "balances") }),
  },
  {
    vue: "useAccount",
    react: "useAccount",
    args: { address: ACCOUNT, maxRetries: 0 },
    mockResponses: { loadAccount: ACCOUNT_RECORD },
    queryKey: n => ["account", n.horizonUrl, n.network, ACCOUNT],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.account, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "account") }),
  },
  {
    vue: "useClaimableBalance",
    react: "useClaimableBalance",
    args: { address: ACCOUNT, maxRetries: 0 },
    mockResponses: {
      claimableBalances: {
        records: [
          {
            id: "00000000a1",
            asset: "native",
            amount: "10.0000000",
            sponsor: OTHER,
            claimants: [{ destination: ACCOUNT, predicate: { unconditional: true } }],
          },
        ],
      },
    },
    // One cache entry per page: page size, direction and cursor follow the address.
    queryKey: n => ["claimableBalance", n.horizonUrl, n.network, ACCOUNT, 10, "next", ""],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.balances, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "balances") }),
  },
  {
    vue: "useFederationLookup",
    react: "useFederationLookup",
    args: { address: FEDERATION_ADDRESS },
    errorStatuses: [404],
    mockResponses: {
      resolveFederation: { stellar_address: FEDERATION_ADDRESS, account_id: ACCOUNT },
    },
    queryKey: () => ["federation", FEDERATION_ADDRESS],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.record, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "record") }),
  },
  {
    vue: "useLiquidityPool",
    react: "useLiquidityPool",
    args: { poolId: POOL_ID, maxRetries: 0 },
    mockResponses: {
      liquidityPools: {
        id: POOL_ID,
        fee_bp: 30,
        type: "constant_product",
        total_trustlines: "3",
        total_shares: "500.0000000",
        reserves: [
          { asset: "native", amount: "100.0000000" },
          { asset: `USDC:${OTHER}`, amount: "25.0000000" },
        ],
      },
    },
    queryKey: n => ["liquidityPool", n.horizonUrl, n.network, POOL_ID],
    callReact: (hook, args) => {
      const state = hook(args.poolId, { maxRetries: args.maxRetries })
      return { data: state.pool, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({
      read: vueRead(composable(args), "pool"),
    }),
  },
  {
    vue: "usePayments",
    react: "usePayments",
    args: { address: ACCOUNT, limit: 5, order: "desc", maxRetries: 0 },
    mockResponses: {
      payments: {
        records: [
          {
            id: "1",
            paging_token: "1",
            type: "payment",
            created_at: "2026-01-01T00:00:00Z",
            transaction_hash: "aa",
            from: OTHER,
            to: ACCOUNT,
            asset_type: "native",
            amount: "1.0000000",
          },
        ],
      },
    },
    queryKey: n => ["payments", n.horizonUrl, n.network, ACCOUNT, 5, "desc", ""],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.payments, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "payments") }),
  },
  {
    vue: "usePaymentHistory",
    react: "usePaymentHistory",
    args: { address: ACCOUNT, limit: 5, order: "desc", maxRetries: 0 },
    mockResponses: {
      payments: {
        records: [
          {
            id: "2",
            paging_token: "2",
            type: "payment",
            created_at: "2026-01-02T00:00:00Z",
            transaction_hash: "bb",
            from: ACCOUNT,
            to: OTHER,
            asset_type: "native",
            amount: "2.0000000",
          },
        ],
      },
    },
    queryKey: n => ["payments", n.horizonUrl, n.network, ACCOUNT, 5, "desc", ""],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.payments, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "payments") }),
  },
  {
    vue: "useSorobanContract",
    react: "useSorobanContract",
    args: { contractId: CONTRACT_ID, method: "get_count", args: [], maxRetries: 0 },
    mockResponses: { simulateTransaction: "SIMULATION_SUCCESS" },
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.data, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "data") }),
  },
  {
    vue: "useContractEvents",
    react: "useContractEvents",
    // A start ledger skips the getLatestLedger lookup; the long interval keeps it to one poll.
    args: { contractIds: [CONTRACT_ID], startLedger: 100, interval: 60_000 },
    mockResponses: { getEvents: { events: [], latestLedger: 101, cursor: "c1" } },
    callReact: (hook, args) => {
      const state = hook(args)
      return {
        data: { events: state.events, latestLedger: state.latestLedger },
        error: state.error,
        loading: state.loading,
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: { events: state.events.value, latestLedger: state.latestLedger.value },
          error: state.error.value,
          loading: state.loading.value,
        }),
      }
    },
  },
  {
    vue: "useAccountExists",
    react: "useAccountExists",
    args: { address: ACCOUNT, maxRetries: 0 },
    // The React hook has no `maxRetries` option, so a 429 or 500 would be retried
    // with backoff; the contract run only covers the outcomes that settle at once.
    // A 404 is not an error here: both sides report `exists: false`.
    errorStatuses: [404],
    mockResponses: { loadAccount: ACCOUNT_RECORD },
    queryKey: n => ["account", n.horizonUrl, n.network, ACCOUNT],
    callReact: (hook, args) => {
      const state = hook({ address: args.address })
      return {
        data: { exists: state.exists, reason: state.reason },
        error: state.error,
        loading: state.loading,
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: { exists: state.exists.value, reason: state.reason.value },
          error: state.error.value,
          loading: state.loading.value,
        }),
      }
    },
  },
  {
    vue: "useAsset",
    react: "useAsset",
    args: { code: "USDC", issuer: OTHER, maxRetries: 0 },
    mockResponses: {
      assets: {
        records: [
          {
            asset_code: "USDC",
            asset_issuer: OTHER,
            home_domain: "example.org",
            accounts: { authorized: 3, authorized_to_maintain_liabilities: 0, unauthorized: 1 },
            balances: {
              authorized: "100.0000000",
              authorized_to_maintain_liabilities: "0.0000000",
              unauthorized: "5.0000000",
            },
            claimable_balances_amount: "0.0000000",
            liquidity_pools_amount: "0.0000000",
            contracts_amount: "0.0000000",
            flags: { auth_required: false, auth_revocable: true, auth_immutable: false },
          },
        ],
      },
    },
    queryKey: n => ["asset", n.horizonUrl, n.network, "USDC", OTHER],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.asset, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "asset") }),
  },
  {
    vue: "useFeeStats",
    react: "useFeeStats",
    args: {},
    // The React hook has no `maxRetries` option (see useAccountExists above).
    errorStatuses: [404],
    mockResponses: {
      feeStats: {
        last_ledger_base_fee: "100",
        fee_charged: { mode: "100", p10: "100", p50: "100", p90: "200", p95: "300", p99: "400" },
      },
    },
    queryKey: n => ["feeStats", n.horizonUrl, n.network],
    // `suggested` is a function and `lastUpdated` a clock reading, so compare the
    // loaded numbers and what `suggested` derives from them.
    callReact: (hook, args) => {
      const state = hook(args)
      return {
        data: state.baseFee
          ? {
              baseFee: state.baseFee,
              percentiles: state.percentiles,
              isSurging: state.isSurging,
              low: state.suggested("low"),
              normal: state.suggested("normal"),
              high: state.suggested("high"),
            }
          : null,
        error: state.error,
        loading: state.loading,
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: state.baseFee.value
            ? {
                baseFee: state.baseFee.value,
                percentiles: state.percentiles.value,
                isSurging: state.isSurging.value,
                low: state.suggested("low"),
                normal: state.suggested("normal"),
                high: state.suggested("high"),
              }
            : null,
          error: state.error.value,
          loading: state.loading.value,
        }),
      }
    },
  },
  {
    vue: "useTrades",
    react: "useTrades",
    args: { address: ACCOUNT, limit: 5, order: "desc", maxRetries: 0 },
    // The React hook has no `maxRetries` option (see useAccountExists above).
    errorStatuses: [404],
    mockResponses: { trades: { records: [], next: async () => ({}), prev: async () => ({}) } },
    queryKey: n => ["trades", n.horizonUrl, n.network, ACCOUNT, "", "", 5, "desc"],
    callReact: (hook, args) => {
      const state = hook({ address: args.address, limit: args.limit, order: args.order })
      return {
        data: { trades: state.trades, hasNext: state.hasNext, hasPrev: state.hasPrev },
        error: state.error,
        loading: state.loading,
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: {
            trades: state.trades.value,
            hasNext: state.hasNext.value,
            hasPrev: state.hasPrev.value,
          },
          error: state.error.value,
          loading: state.loading.value,
        }),
      }
    },
  },
  {
    vue: "useOffers",
    react: "useOffers",
    // The React hook has no `maxRetries` option, so a 429 or 500 would be retried
    // with backoff; the contract run only covers the outcomes that settle at once.
    errorStatuses: [404],
    args: { address: ACCOUNT, limit: 5, order: "desc" },
    mockResponses: {
      offers: {
        records: [
          {
            id: 7,
            seller: ACCOUNT,
            selling: { asset_type: "native" },
            buying: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: OTHER },
            amount: "10.0000000",
            price_r: { n: 1, d: 4 },
            price: "0.2500000",
          },
        ],
        next: async () => ({}),
        prev: async () => ({}),
      },
    },
    queryKey: n => ["offers", n.horizonUrl, n.network, ACCOUNT, 5, "desc", undefined],
    callReact: (hook, args) => {
      const state = hook(args)
      return {
        data: { offers: state.offers, hasNext: state.hasNext, hasPrev: state.hasPrev },
        error: state.error,
        loading: state.loading,
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: {
            offers: state.offers.value,
            hasNext: state.hasNext.value,
            hasPrev: state.hasPrev.value,
          },
          error: state.error.value,
          loading: state.loading.value,
        }),
      }
    },
  },
  {
    vue: "useOrderBook",
    react: "useOrderbook",
    // The React export is spelt `useOrderbook`; its file is `useOrderBook.ts`.
    reactFile: "useOrderBook",
    // The React hook has no `maxRetries` option (see useOffers above).
    errorStatuses: [404],
    args: { selling: "XLM", buying: USDC, limit: 20 },
    mockResponses: {
      orderbook: {
        bids: [{ price: "0.2000000", amount: "5.0000000", price_r: { n: 1, d: 5 } }],
        asks: [{ price: "0.2500000", amount: "8.0000000", price_r: { n: 1, d: 4 } }],
      },
    },
    queryKey: n => ["orderbook", n.horizonUrl, n.network, "XLM", `USDC:${OTHER}`, 20],
    // `lastUpdated` is a clock reading, so it is left out of the comparison.
    callReact: (hook, args) => {
      const state = hook(args)
      return {
        data: state.asks.length
          ? {
              bids: state.bids,
              asks: state.asks,
              spread: state.spread,
              midPrice: state.midPrice,
            }
          : null,
        error: state.error,
        loading: state.loading,
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: state.data.value
            ? {
                bids: state.bids.value,
                asks: state.asks.value,
                spread: state.data.value.spread,
                midPrice: state.data.value.midPrice,
              }
            : null,
          error: state.error.value,
          loading: state.loading.value,
        }),
      }
    },
  },
  {
    vue: "useTransaction",
    react: "useTransaction",
    // A 404 is not an error here: both sides report `status: "not_found"`.
    args: { hash: "ab".repeat(32), maxRetries: 0 },
    mockResponses: {
      transactions: {
        hash: "ab".repeat(32),
        successful: true,
        ledger: 123,
        created_at: "2026-01-01T00:00:00Z",
        fee_charged: "100",
        envelope_xdr: "AAAA",
      },
    },
    queryKey: n => ["transaction", n.horizonUrl, n.network, "ab".repeat(32)],
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.transaction, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "transaction") }),
  },
  {
    vue: "usePaymentPaths",
    react: "usePaymentPaths",
    // The React hook has no `maxRetries` option (see useOffers above).
    //
    // Known difference: `watch` / `interval` polling exists only in the React hook;
    // the Vue composable fetches once. The row compares a single fetch.
    errorStatuses: [404],
    args: {
      mode: "strictSend",
      sourceAsset: "XLM",
      sourceAmount: "10",
      destinationAsset: USDC,
    },
    mockResponses: {
      strictSendPaths: {
        records: [
          {
            source_amount: "10.0000000",
            destination_amount: "2.0000000",
            path: [],
          },
        ],
      },
    },
    queryKey: n => [
      "paymentPaths",
      n.horizonUrl,
      n.network,
      "strictSend",
      "native",
      `USDC:${OTHER}`,
      "10",
      "",
    ],
    // `lastUpdated` is a clock reading, so it is left out of the comparison.
    callReact: (hook, args) => {
      const state = hook(args)
      return {
        data: state.paths.length ? state.paths : null,
        error: state.error,
        loading: state.loading,
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: state.paths.value.length ? state.paths.value : null,
          error: state.error.value,
          loading: state.loading.value,
        }),
      }
    },
  },
  {
    vue: "useTransactionHistory",
    react: "useTransactionHistory",
    // The React hook has no `maxRetries` option, so a 429 or 500 would be retried
    // with backoff; the contract run only covers the outcomes that settle at once.
    errorStatuses: [404],
    args: { address: ACCOUNT, limit: 5, order: "desc" },
    mockResponses: {
      transactions: {
        records: [
          {
            hash: "ab".repeat(32),
            ledger: 123,
            created_at: "2026-01-01T00:00:00Z",
            source_account: ACCOUNT,
            fee_charged: "100",
            operation_count: 1,
            successful: true,
            memo: "hello",
            memo_type: "text",
          },
        ],
        next: async () => ({}),
        prev: async () => ({}),
      },
    },
    queryKey: n => ["transactionHistory", n.horizonUrl, n.network, ACCOUNT, 5, "desc", ""],
    callReact: (hook, args) => {
      const state = hook(args)
      return {
        data: {
          transactions: state.transactions,
          hasNext: state.hasNext,
          hasPrev: state.hasPrev,
        },
        error: state.error,
        loading: state.loading,
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: {
            transactions: state.transactions.value,
            hasNext: state.hasNext.value,
            hasPrev: state.hasPrev.value,
          },
          error: state.error.value,
          loading: state.loading.value,
        }),
      }
    },
  },
  // `createAccount` refuses a destination that already exists, so only the
  // signer's own account loads; every other account is a 404.
  actionRow(
    "useCreateAccount",
    "useCreateAccount",
    "createAccount",
    { destination: OTHER, startingBalance: "5" },
    {
      feeStats: { last_ledger_base_fee: "100" },
      ledgers: { records: [{ base_reserve_in_stroops: "5000000" }] },
      loadAccount: ([address]: unknown[]) => {
        if (address === ACCOUNT) return undefined
        throw Object.assign(new Error("HTTP 404"), {
          response: {
            status: 404,
            data: { status: 404, type: "https://stellar.org/horizon-errors/not_found" },
          },
        })
      },
    }
  ),
  {
    // Exercises `createOffer`; `updateOffer` and `cancelOffer` share its `perform` wrapper.
    // The React hook's file is `useManagerOffer.ts`. Unlike the single-action hooks,
    // a failed offer resolves `null` and reports through `error` instead of rejecting.
    ...actionRow("useManageOffer", "useManageOffer", "createOffer", {
      selling: "XLM",
      buying: USDC,
      amount: "10",
      price: "0.25",
    }),
    reactFile: "useManagerOffer",
  },
  {
    vue: "useAnchor",
    react: "useAnchor",
    // Known difference: the React hook keeps its result in component state and has no
    // cache entry; the Vue composable caches under ["anchor", network, domain]. So this
    // row compares requests, data and errors but declares no `queryKey`.
    //
    // Known difference: Vue's `useAnchor` goes through the shared query, which retries
    // a rate-limited (429) request after the server's delay; the React hook reports it
    // at once. So the row covers the outcomes that settle immediately in both.
    errorStatuses: [404, 500],
    args: { homeDomain: ANCHOR_DOMAIN },
    mockResponses: { stellarToml: ANCHOR_TOML },
    callReact: (hook, args) => {
      const state = hook(args)
      return { data: state.anchor, error: state.error, loading: state.loading }
    },
    callVue: (composable, args) => ({ read: vueRead(composable(args), "anchor") }),
  },
  {
    vue: "useSep10Auth",
    react: "useSep10Auth",
    // Known difference: the React hook's `authenticate` uses the anchor its own
    // `useAnchor` has loaded and refuses to run before it has ("Anchor configuration
    // not loaded yet"); the Vue composable loads the anchor inside `authenticate`.
    // `loadFirst` has React finish loading, as a user clicking a button would.
    loadFirst: true,
    args: { homeDomain: ANCHOR_DOMAIN },
    mockResponses: {
      stellarToml: ANCHOR_TOML,
      // Functions: a SEP-10 challenge carries a nonce and an expiry, so each is built fresh.
      sep10Challenge: () => ({
        transaction: WebAuth.buildChallengeTx(
          ANCHOR_SIGNER,
          ACCOUNT,
          ANCHOR_DOMAIN,
          300,
          TESTNET_PASSPHRASE,
          ANCHOR_DOMAIN
        ),
      }),
      sep10Token: () => ({ token: ANCHOR_JWT }),
    },
    callReact: (hook, args) => {
      const state = hook(args)
      return {
        data: { token: state.token, authenticated: state.authenticated },
        error: state.error,
        loading: state.loading,
        run: () => state.authenticate(),
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: { token: state.token.value, authenticated: state.authenticated.value },
          error: state.error.value,
          loading: state.loading.value,
        }),
        run: () => state.authenticate(),
      }
    },
  },
  {
    // React exports `useFriendbot` from `useFriendBot.ts`.
    vue: "useFriendBot",
    react: "useFriendbot",
    reactFile: "useFriendBot",
    args: { address: ACCOUNT },
    mockResponses: { friendbot: {} },
    callReact: (hook, args) => {
      const state = hook()
      return {
        data: state.funded,
        error: state.error,
        loading: state.loading,
        run: () => state.fund(args.address),
      }
    },
    callVue: (composable, args) => {
      const state = composable()
      return {
        read: () => ({
          data: state.funded.value,
          error: state.error.value,
          loading: state.loading.value,
        }),
        run: () => state.fund(args.address),
      }
    },
  },
  {
    vue: "useStreamPayments",
    react: "useStreamPayments",
    // The stream has no HTTP status of its own: every scenario is a dropped
    // connection, which both report as a NETWORK_ERROR while they reconnect.
    args: { address: ACCOUNT },
    mockResponses: {
      payments: {
        records: [
          {
            id: "3",
            paging_token: "3",
            type: "payment",
            created_at: "2026-01-03T00:00:00Z",
            transaction_hash: "cc",
            from: OTHER,
            to: ACCOUNT,
            asset_type: "native",
            amount: "3.0000000",
          },
        ],
      },
    },
    callReact: (hook, args) => {
      const state = hook(args)
      return {
        data: { payments: state.payments, connected: state.connected, cursor: state.cursor },
        error: state.error,
        loading: false,
      }
    },
    callVue: (composable, args) => {
      const state = composable(args)
      return {
        read: () => ({
          data: {
            payments: state.payments.value,
            connected: state.connected.value,
            cursor: state.cursor.value,
          },
          error: state.error.value,
          loading: false,
        }),
      }
    },
  },
  actionRow("useSendPayment", "useSendPayment", "send", { to: OTHER, asset: "XLM", amount: "1" }),
  actionRow("useAddTrustline", "useAddTrustline", "addTrustline", { asset: USDC }),
  actionRow("usePathPayment", "usePathPayment", "pathPayment", {
    mode: "strictSend",
    destination: OTHER,
    sendAsset: "XLM",
    sendAmount: "10",
    destAsset: USDC,
    destMin: "2",
    path: [],
  }),
  {
    ...actionRow("useSetOptions", "useSetOptions", "setOptions", {
      homeDomain: "example.org",
      allowLockout: true,
    }),
    mockResponses: {
      fetchBaseFee: 100,
      submitTransaction: SUBMITTED,
      loadAccount: { ...ACCOUNT_RECORD, signers: [{ key: ACCOUNT, weight: 1 }] },
    },
  },
  {
    vue: "useManageData",
    react: "useManageData",
    args: { name: "memo", value: "hello" },
    mockResponses: { loadAccount: ACCOUNT_RECORD, fetchBaseFee: 100, submitTransaction: SUBMITTED },
    callReact: (hook, input) => {
      const state = hook()
      return {
        data: state.result,
        error: state.error,
        loading: state.loading,
        run: () => state.setData(input.name, input.value),
      }
    },
    callVue: (composable, input) => {
      const state = composable()
      return { read: vueRead(state, "result"), run: () => state.setData(input.name, input.value) }
    },
  },
  actionRow("useFeeBump", "useFeeBump", "feeBump", { innerXdr: FEE_BUMP_INNER_XDR, fee: "500" }),
  actionRow("useCreateClaimableBalance", "useCreateClaimableBalance", "createClaimableBalance", {
    asset: "XLM",
    amount: "1",
    claimants: [{ destination: OTHER }],
  }),
  actionRow(
    "useClaimClaimableBalance",
    "useClaimClaimableBalance",
    "claim",
    {
      balanceId: "00000000" + "a".repeat(64),
    },
    {
      claimableBalances: {
        id: "00000000" + "a".repeat(64),
        asset: "native",
        amount: "1",
        sponsor: OTHER,
        claimants: [{ destination: ACCOUNT, predicate: { unconditional: true } }],
      },
    }
  ),
  {
    ...actionRow("useAccountMerge", "useAccountMerge", "merge", { destination: OTHER }),
    mockResponses: {
      loadAccount: {
        ...ACCOUNT_RECORD,
        balances: [{ asset_type: "native", balance: "100.0000000" }],
        signers: [{ key: ACCOUNT, weight: 1 }],
        data_attr: {},
        num_sponsoring: 0,
      },
      fetchBaseFee: 100,
      submitTransaction: SUBMITTED,
      offers: { records: [] },
    },
  },
  actionRow("useLiquidityPoolActions", "useLiquidityPoolActions", "deposit", {
    poolId: POOL_ID,
    maxAmountA: "10",
    maxAmountB: "2",
    minPrice: "0.1",
    maxPrice: "0.3",
  }),
  {
    ...actionRow("useSorobanWrite", "useSorobanWrite", "invoke", {
      contractId: CONTRACT_ID,
      method: "increment",
      args: [],
    }),
    mockResponses: {
      loadAccount: ACCOUNT_RECORD,
      simulateTransaction: "SIMULATION_SUCCESS",
      sendTransaction: { status: "PENDING", hash: "parity-hash" },
      getTransaction: "TRANSACTION_SUCCESS",
    },
    // React keeps `{ hash, result }`; Vue adds the outcome `status`. Compare the shared fields.
    callVue: (composable, input) => {
      const state = composable()
      const read = vueRead(state, "result")
      return {
        read: () => {
          const snapshot = read()
          const data = snapshot.data as { hash: string; result: unknown } | null
          return { ...snapshot, data: data && { hash: data.hash, result: data.result } }
        },
        run: () => state.invoke(input),
      }
    },
  },
]

/**
 * Exported composables with no React twin, and why. A name here is exempt from
 * the parity table; anything else exported without a row fails the test.
 */
export const VUE_ONLY: Record<string, string> = {
  useManagerOffer:
    "A misspelt alias of useManageOffer, kept for compatibility: it is the same function (see useManagerOffer.test.ts), so the useManageOffer row covers it. React exports only useManageOffer.",
  useStellarRuntime:
    "Vue's injection accessor for the plugin runtime; React reads context through StellarProvider.",
  useSignMessage:
    "React has useSignMessage too, but neither makes a Horizon or RPC request: both call the same core signMessage action, so the codes match by construction. useSignMessage.test.ts checks WALLET_UNSUPPORTED, WALLET_REQUEST_REJECTED and that a signature passes verifyMessage.",
  useNetwork:
    "React has useNetwork too, but neither makes a Horizon or RPC request, so a parity row would have nothing to compare. The Vue API also differs on purpose (switchNetwork, isMismatch); see docs/vue/use-network.md and useNetwork.test.ts.",
  useWallet:
    "React has useWallet too, but neither makes a Horizon or RPC request: both run the same core wallet connection controller (createWalletConnectionController), so connect, disconnect and the WALLET_REQUEST_REJECTED code match by construction. useWallet.test.ts checks them.",
}

/** The `use*` composables `packageExports` lists that have neither a table row nor an exemption. */
export function missingParityRows(
  packageExports: Record<string, unknown>,
  table: readonly ParityRow[] = PARITY_TABLE,
  exempt: Record<string, string> = VUE_ONLY
): string[] {
  const covered = new Set(table.map(row => row.vue))
  return Object.keys(packageExports)
    .filter(name => /^use[A-Z]/.test(name) && typeof packageExports[name] === "function")
    .filter(name => !covered.has(name) && !(name in exempt))
    .sort()
}
