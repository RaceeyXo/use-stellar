"use client"

import type { CSSProperties } from "react"
import {
  DEFAULT_ERROR_MESSAGES,
  isValidAssetCode,
  isValidStellarAddress,
  useWallet,
} from "use-stellar"
import type { Asset, StellarError } from "use-stellar"

/**
 * Circle's testnet USDC. Get some at https://faucet.circle.com (choose Stellar
 * testnet) after adding a trustline on the trustline page.
 */
export const TESTNET_USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWTTCJM4RTWA6FCIGGLCUAW24G2NBDUTAPP"
export const TESTNET_USDC = { code: "USDC", issuer: TESTNET_USDC_ISSUER } as const

export const explorerTx = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`
export const explorerAccount = (address: string) =>
  `https://stellar.expert/explorer/testnet/account/${address}`

/** A positive amount with at most 7 decimals, as Stellar accepts. */
export function isAmount(value: string): boolean {
  return /^\d+(\.\d{1,7})?$/.test(value.trim()) && /[1-9]/.test(value)
}

/** "XLM" or "CODE:ISSUER" → an Asset, or null when it is not valid. */
export function parseAsset(text: string): Asset | null {
  const value = text.trim()
  if (value.toUpperCase() === "XLM") return "XLM"
  const [code, issuer, ...rest] = value.split(":")
  if (rest.length || !code || !issuer) return null
  if (!isValidAssetCode(code) || !isValidStellarAddress(issuer)) return null
  return { code, issuer }
}

export function assetLabel(asset: Asset): string {
  return typeof asset === "string" ? asset : asset.code
}

/** Plain-language messages for the errors these pages hit most. */
const PLAIN: Partial<Record<StellarError["code"], string>> = {
  WALLET_REQUEST_REJECTED: "You declined the request in your wallet. Nothing was sent.",
  WALLET_NOT_CONNECTED: "Connect a wallet first.",
  WRONG_NETWORK: "Your wallet is on another network. Switch it to Testnet and try again.",
  ACCOUNT_NOT_FOUND: "This account is not funded yet. Fund it with Friendbot first.",
  RATE_LIMITED: "Too many requests. Wait a few seconds and try again.",
  NETWORK_ERROR: "Could not reach the Stellar testnet. Check your connection and try again.",
} as Partial<Record<StellarError["code"], string>>

export function plainError(error: StellarError): string {
  return PLAIN[error.code] ?? DEFAULT_ERROR_MESSAGES[error.code] ?? error.message
}

export function ErrorText({ error }: { error: StellarError | null }) {
  if (!error) return null
  return (
    <p role="alert" style={styles.failure}>
      {plainError(error)}
    </p>
  )
}

/** Explains why a form is disabled and offers to connect. */
export function ConnectNotice({ reason }: { reason: string }) {
  const wallet = useWallet()
  if (wallet.connected) return null
  return (
    <div style={styles.notice}>
      <p style={{ margin: 0 }}>{reason}</p>
      <button
        type="button"
        style={styles.button}
        disabled={wallet.connecting}
        onClick={() => wallet.connect("freighter").catch(() => undefined)}
      >
        {wallet.connecting ? "Connecting…" : "Connect Freighter"}
      </button>
    </div>
  )
}

export function TxLink({ hash }: { hash?: string | null }) {
  if (!hash) return null
  return (
    <a style={styles.link} target="_blank" rel="noreferrer" href={explorerTx(hash)}>
      View transaction on Stellar Expert ↗
    </a>
  )
}

export const styles = {
  stack: { display: "flex", flexDirection: "column", gap: 12, minWidth: 0 },
  label: { display: "flex", flexDirection: "column", gap: 6, color: "#a1a1aa", fontSize: 12 },
  input: {
    padding: 10,
    borderRadius: 8,
    border: "1px solid #3f3f46",
    background: "#09090b",
    color: "white",
    minWidth: 0,
    fontSize: 14,
  },
  button: {
    padding: "10px 12px",
    borderRadius: 8,
    border: 0,
    fontWeight: 700,
    cursor: "pointer",
  },
  hint: { color: "#a1a1aa", fontSize: 13, lineHeight: 1.5, overflowWrap: "anywhere", margin: 0 },
  success: { color: "#4ade80", fontSize: 13, margin: 0 },
  failure: { color: "#f87171", fontSize: 13, margin: 0 },
  link: { color: "#7dd3fc", fontSize: 13 },
  notice: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    padding: 10,
    borderRadius: 8,
    background: "#27272a",
    color: "#e4e4e7",
    fontSize: 13,
  },
  row: {
    display: "flex",
    justifyContent: "space-between",
    gap: 8,
    borderBottom: "1px solid #27272a",
    padding: "6px 0",
    fontSize: 12,
    fontVariantNumeric: "tabular-nums",
  },
} satisfies Record<string, CSSProperties>
