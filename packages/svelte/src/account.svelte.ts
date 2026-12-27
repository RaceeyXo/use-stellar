import { untrack } from "svelte"
import {
  accountKey,
  fetchAccount,
  isValidStellarAddress,
  toStellarError,
  type AccountInfo,
  type StellarError,
} from "use-stellar/core"
import { createQuery, type QueryState } from "./internal/createQuery.svelte.js"
import { read, type MaybeGetter } from "./internal/getter.js"
import { getStellarRuntime, type StellarRuntime } from "./runtime.svelte.js"

export interface UseAccountOptions {
  /**
   * The account to read. Omitted (`undefined`): the connected wallet's
   * address. `null` or `""` keeps the read idle.
   */
  address?: string | null
  /** How long cached data counts as fresh, in ms. Defaults to the runtime's. */
  staleTime?: number
  /** Retries after a rate limit (429). Defaults to 3; 0 disables. */
  maxRetries?: number
}

export interface UseAccountReturn {
  readonly account: AccountInfo | null
  readonly loading: boolean
  readonly error: StellarError | null
  /** True when account data is still shown after a refresh failed. */
  readonly isStale: boolean
  refetch: () => void
}

/**
 * The query every account read shares. Balance, account and account-exists
 * reads of one address use the same `accountKey` and the same `fetchAccount`,
 * so they make one request and store one shape in the cache.
 */
export function createAccountQuery(
  runtime: StellarRuntime,
  options: MaybeGetter<UseAccountOptions | undefined>
): { readonly address: string | null; query: QueryState<AccountInfo> } {
  const address = $derived.by(() => {
    const requested = read(options)?.address
    const value = requested === undefined ? runtime.wallet.address : requested
    return value?.trim() || null
  })

  const query = createQuery<AccountInfo>({
    store: runtime.queryStore,
    queryKey: () =>
      address
        ? accountKey(runtime.networkConfig.horizonUrl, runtime.networkConfig.network, address)
        : ["account", "disabled"],
    queryFn: () => {
      // A retry must use the address and endpoints of the entry that started it.
      const { networkConfig } = runtime
      const current = address!
      return untrack(() => fetchAccount(networkConfig, { address: current }))
    },
    enabled: () => address !== null,
    staleTime: () => read(options)?.staleTime,
    maxRetries: () => read(options)?.maxRetries,
  })

  return {
    get address() {
      return address
    },
    query,
  }
}

/**
 * Reads an account: balances, sequence, signers, thresholds and data entries.
 * Pass a function to follow `$state`:
 *
 * ```ts
 * let address = $state("G...")
 * const account = useAccount(() => ({ address }))
 * ```
 *
 * Read the fields as `account.account`; destructuring them loses reactivity.
 */
export function useAccount(options: MaybeGetter<UseAccountOptions> = {}): UseAccountReturn {
  const { query } = createAccountQuery(getStellarRuntime(), options)
  const error = $derived(query.error ? toStellarError(query.error) : null)

  return {
    get account() {
      return query.data
    },
    get loading() {
      return query.loading
    },
    get error() {
      return error
    },
    get isStale() {
      return query.data !== null && error !== null
    },
    refetch: () => {
      void query.refetch()
    },
  }
}

export type AccountExistsReason = "exists" | "not_funded" | "invalid_format" | "idle"

export type UseAccountExistsOptions = UseAccountOptions

export interface UseAccountExistsReturn {
  /** `null` while idle or loading. A missing account is `false`, not an error. */
  readonly exists: boolean | null
  readonly reason: AccountExistsReason
  readonly loading: boolean
  /** Only failures other than "not found": a rate limit, a server error. */
  readonly error: StellarError | null
  refetch: () => void
}

/**
 * Whether an address is a funded account. An unfunded address is
 * `exists: false` with `reason: "not_funded"`, and a malformed one is
 * `reason: "invalid_format"` without a request.
 */
export function useAccountExists(
  options: MaybeGetter<UseAccountExistsOptions> = {}
): UseAccountExistsReturn {
  const runtime = getStellarRuntime()
  const requested = $derived.by(() => {
    const value = read(options)?.address
    const address = value === undefined ? runtime.wallet.address : value
    return address?.trim() || null
  })
  const formatValid = $derived(!requested || isValidStellarAddress(requested))
  const account = createAccountQuery(runtime, () => ({
    ...read(options),
    // A malformed address never reaches Horizon.
    address: formatValid ? requested : null,
  }))
  const { query } = account
  const error = $derived(query.error ? toStellarError(query.error) : null)
  const notFound = $derived(error?.code === "ACCOUNT_NOT_FOUND")

  const reason = $derived.by<AccountExistsReason>(() => {
    if (!requested) return "idle"
    if (!formatValid) return "invalid_format"
    if (notFound) return "not_funded"
    return query.data ? "exists" : "idle"
  })

  return {
    get exists() {
      if (reason === "exists") return true
      if (reason === "not_funded" || reason === "invalid_format") return false
      return null
    },
    get reason() {
      return reason
    },
    get loading() {
      return account.address !== null && query.loading
    },
    get error() {
      return account.address !== null && !notFound ? error : null
    },
    refetch: () => {
      void query.refetch()
    },
  }
}
