import type { NetworkConfig, StellarNetwork } from "../types"

export type AccountDataKind =
  | "account"
  | "payments"
  | "transactionHistory"
  | "offers"
  | "claimableBalance"

export interface InvalidatableStore {
  invalidatePrefix?: (prefix: readonly unknown[]) => void
}

/** Invalidates only the named accounts across account-scoped query families. */
export function invalidateAccountData(
  store: InvalidatableStore | undefined,
  networkConfig: NetworkConfig,
  network: StellarNetwork,
  accounts: Array<string | null | undefined>,
  kinds: AccountDataKind[] = ["account", "payments", "transactionHistory", "claimableBalance"]
): void {
  const invalidatePrefix = store?.invalidatePrefix
  if (!invalidatePrefix) return
  for (const address of new Set(accounts.filter((value): value is string => Boolean(value)))) {
    for (const kind of kinds) {
      invalidatePrefix([kind, networkConfig.horizonUrl, network, address])
    }
  }
}
