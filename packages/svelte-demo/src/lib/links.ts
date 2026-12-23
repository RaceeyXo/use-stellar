import type { Asset } from "use-stellar/core"

/**
 * The demo is testnet-only: every link here points at testnet explorers or the
 * testnet friendbot. Never swap these for pubnet links.
 */
export function explorerAccountUrl(address: string): string {
  return `https://stellar.expert/explorer/testnet/account/${address}`
}

export function explorerTransactionUrl(hash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`
}

export function friendbotUrl(address: string): string {
  return `https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`
}

/** Human label for a balance/payment asset. */
export function assetLabel(asset: Asset): string {
  if (asset === "XLM") {
    return "XLM"
  }
  if (asset === "liquidity_pool_shares") {
    return "pool shares"
  }
  return asset.code
}

export function shortenAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address
}

/** Formats an ISO timestamp for display, falling back to the raw value. */
export function formatTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}
