import { getHorizonServer } from "../utils"
import { createStellarError, toStellarError } from "../errors"
import { assetKey } from "../cache/keys"
import type { NetworkConfig } from "../types"

export { assetKey }

export interface AssetInfo {
  code: string
  issuer: string
  supply: string
  homeDomain?: string
  numAccounts: number
  flags: {
    authRequired: boolean
    authRevocable: boolean
    authImmutable: boolean
    /**
     * The issuer can claw the asset back from holders' trustlines (CAP-35).
     * Worth telling a user before they accept the asset.
     */
    authClawbackEnabled: boolean
  }
}

/** Horizon asset record fields this module reads; older Horizon versions sent `amount`/`num_accounts`. */
interface HorizonAssetRecord {
  asset_code: string
  asset_issuer: string
  home_domain?: string
  amount?: string
  num_accounts?: number
  accounts?: {
    authorized?: number
    authorized_to_maintain_liabilities?: number
    unauthorized?: number
  }
  balances?: {
    authorized?: string
    authorized_to_maintain_liabilities?: string
    unauthorized?: string
  }
  claimable_balances_amount?: string
  liquidity_pools_amount?: string
  contracts_amount?: string
  flags: {
    auth_required: boolean
    auth_revocable: boolean
    auth_immutable: boolean
    auth_clawback_enabled?: boolean
  }
}

const STROOPS_PER_UNIT = 10_000_000n

/** Parses a Horizon amount ("12.3400000") to stroops; anything else counts as 0. */
function toStroops(amount: string | undefined): bigint {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount ?? "")
  if (!match) return 0n
  return BigInt(match[1]) * STROOPS_PER_UNIT + BigInt((match[2] ?? "").padEnd(7, "0"))
}

function fromStroops(stroops: bigint): string {
  const fraction = (stroops % STROOPS_PER_UNIT).toString().padStart(7, "0")
  return `${stroops / STROOPS_PER_UNIT}.${fraction}`
}

/**
 * Total supply: every balance held in trustlines (authorized or not), plus what
 * sits in claimable balances, liquidity pools and contracts. Horizon dropped the
 * old `amount` field (authorized trustlines only), so it is only a fallback.
 */
function assetSupply(raw: HorizonAssetRecord): string {
  if (!raw.balances) return raw.amount ?? "0.0000000"
  const parts = [
    raw.balances.authorized,
    raw.balances.authorized_to_maintain_liabilities,
    raw.balances.unauthorized,
    raw.claimable_balances_amount,
    raw.liquidity_pools_amount,
    raw.contracts_amount,
  ]
  return fromStroops(parts.reduce((sum, part) => sum + toStroops(part), 0n))
}

/** Accounts holding a trustline to the asset, whatever its authorization. */
function assetHolders(raw: HorizonAssetRecord): number {
  if (!raw.accounts) return raw.num_accounts ?? 0
  return (
    (raw.accounts.authorized ?? 0) +
    (raw.accounts.authorized_to_maintain_liabilities ?? 0) +
    (raw.accounts.unauthorized ?? 0)
  )
}

export async function fetchAsset(
  networkConfig: NetworkConfig,
  params: { code: string; issuer: string },
  options: { signal?: AbortSignal } = {}
): Promise<AssetInfo> {
  const { code, issuer } = params
  try {
    const server = getHorizonServer(networkConfig)
    const res = await server.assets().forCode(code).forIssuer(issuer).call()

    const raw = res.records[0] as HorizonAssetRecord | undefined
    if (!raw) {
      throw createStellarError("ASSET_NOT_FOUND", `Asset ${code}:${issuer} not found.`)
    }

    return {
      code: raw.asset_code,
      issuer: raw.asset_issuer,
      supply: assetSupply(raw),
      numAccounts: assetHolders(raw),
      homeDomain: raw.home_domain,
      flags: {
        authRequired: raw.flags.auth_required,
        authRevocable: raw.flags.auth_revocable,
        authImmutable: raw.flags.auth_immutable,
        authClawbackEnabled: raw.flags.auth_clawback_enabled === true,
      },
    }
  } catch (err) {
    if (options.signal?.aborted) throw err
    const stellarError = toStellarError(err)
    throw stellarError ?? err
  }
}
