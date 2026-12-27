import { toStellarError, type Asset, type Balance, type StellarError } from "use-stellar/core"
import { createAccountQuery, type UseAccountOptions } from "./account.svelte.js"
import { read, type MaybeGetter } from "./internal/getter.js"
import { getStellarRuntime } from "./runtime.svelte.js"

export interface UseBalanceOptions extends UseAccountOptions {
  /** `"XLM"` (the default) or an issued asset, `{ code, issuer }`. */
  asset?: Asset
}

export interface UseBalanceReturn {
  /** The balance of `asset`, or `null` when the account holds none or is not loaded. */
  readonly balance: string | null
  /** Every balance on the account. */
  readonly balances: Balance[]
  readonly loading: boolean
  readonly error: StellarError | null
  refetch: () => void
}

function matchesAsset(balance: Balance, asset: Asset): boolean {
  if (asset === "XLM") return balance.asset === "XLM"
  if (typeof asset !== "object") return balance.asset === asset
  return (
    typeof balance.asset === "object" &&
    balance.asset.code === asset.code &&
    balance.asset.issuer === asset.issuer
  )
}

const NO_BALANCES: Balance[] = []

/**
 * Reads an account's balance of one asset, and all its balances. Shares one
 * request and cache entry with `useAccount` and `useAccountExists` for the
 * same address. Pass a function to follow `$state`:
 *
 * ```ts
 * let address = $state("G...")
 * const xlm = useBalance(() => ({ address }))
 * ```
 *
 * Read the fields as `xlm.balance`; destructuring them loses reactivity.
 */
export function useBalance(options: MaybeGetter<UseBalanceOptions> = {}): UseBalanceReturn {
  const { query } = createAccountQuery(getStellarRuntime(), options)
  const balances = $derived(query.data?.balances ?? NO_BALANCES)
  const asset = $derived(read(options).asset ?? "XLM")

  return {
    get balance() {
      return balances.find(item => matchesAsset(item, asset))?.balance ?? null
    },
    get balances() {
      return balances
    },
    get loading() {
      return query.loading
    },
    get error() {
      return query.error ? toStellarError(query.error) : null
    },
    refetch: () => {
      void query.refetch()
    },
  }
}
