import { StrKey } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors"

export type Sep7Memo =
  | { type: "text"; value: string }
  | { type: "id"; value: string }
  | { type: "hash" | "return"; value: string }

export interface PaymentUriOptions {
  destination: string
  amount?: string
  assetCode?: string
  assetIssuer?: string
  memo?: Sep7Memo
  message?: string
  originDomain?: string
  signature?: string
}

export interface TransactionUriOptions {
  xdr: string
  message?: string
  originDomain?: string
  signature?: string
}

export type ParsedStellarUri =
  | ({ operation: "pay"; originVerified: false } & PaymentUriOptions)
  | ({ operation: "tx"; originVerified: false } & TransactionUriOptions)

function invalid(message: string): never {
  throw createStellarError("VALIDATION_ERROR", `Invalid SEP-7 URI: ${message}`)
}

function validateAddress(address: string, field: string): void {
  if (!StrKey.isValidEd25519PublicKey(address) && !StrKey.isValidMed25519PublicKey(address)) {
    invalid(`${field} must be a valid Stellar account address`)
  }
}

function validateAmount(amount: string): void {
  if (!/^\d+(?:\.\d{1,7})?$/.test(amount) || !/[1-9]/.test(amount)) {
    invalid("amount must be a positive decimal with at most seven fractional digits")
  }
}

function validateMemo(memo: Sep7Memo): void {
  if (memo.type === "text" && new TextEncoder().encode(memo.value).length > 28) {
    invalid("text memo exceeds 28 UTF-8 bytes")
  }
  if (memo.type === "id") {
    if (!/^\d+$/.test(memo.value) || BigInt(memo.value) > 18_446_744_073_709_551_615n) {
      invalid("id memo must be an unsigned 64-bit integer")
    }
  }
  if ((memo.type === "hash" || memo.type === "return") && !/^[0-9a-fA-F]{64}$/.test(memo.value)) {
    invalid(`${memo.type} memo must be 32 bytes of hexadecimal data`)
  }
}

function validateOrigin(domain: string): void {
  if (!/^[a-z0-9.-]+(?::\d+)?$/i.test(domain) || domain.includes("..")) {
    invalid("origin_domain is not a safe domain")
  }
}

function setCommon(params: URLSearchParams, options: { message?: string; originDomain?: string; signature?: string }): void {
  if (options.message) params.set("msg", options.message)
  if (options.originDomain) {
    validateOrigin(options.originDomain)
    params.set("origin_domain", options.originDomain)
  }
  if (options.signature) params.set("signature", options.signature)
}

export function createPaymentUri(options: PaymentUriOptions): string {
  validateAddress(options.destination, "destination")
  if (options.amount) validateAmount(options.amount)
  if (Boolean(options.assetCode) !== Boolean(options.assetIssuer)) {
    invalid("asset_code and asset_issuer must be provided together")
  }
  if (options.assetCode && options.assetIssuer) {
    if (!/^[a-z0-9]{1,12}$/i.test(options.assetCode)) invalid("asset_code is invalid")
    validateAddress(options.assetIssuer, "asset_issuer")
  }
  if (options.memo) validateMemo(options.memo)
  const params = new URLSearchParams({ destination: options.destination })
  if (options.amount) params.set("amount", options.amount)
  if (options.assetCode) params.set("asset_code", options.assetCode)
  if (options.assetIssuer) params.set("asset_issuer", options.assetIssuer)
  if (options.memo) {
    params.set("memo", options.memo.value)
    params.set("memo_type", options.memo.type)
  }
  setCommon(params, options)
  return `web+stellar:pay?${params.toString()}`
}

export function createTransactionUri(options: TransactionUriOptions): string {
  if (!options.xdr.trim() || !/^[A-Za-z0-9+/=_-]+$/.test(options.xdr)) invalid("xdr is not valid encoded data")
  const params = new URLSearchParams({ xdr: options.xdr })
  setCommon(params, options)
  return `web+stellar:tx?${params.toString()}`
}

export function parseStellarUri(value: string): ParsedStellarUri {
  if (!value.startsWith("web+stellar:")) invalid("scheme must be web+stellar")
  const separator = value.indexOf("?")
  if (separator < 0) invalid("query parameters are missing")
  const operation = value.slice("web+stellar:".length, separator)
  const params = new URLSearchParams(value.slice(separator + 1))
  const originDomain = params.get("origin_domain") ?? undefined
  const signature = params.get("signature") ?? undefined
  const message = params.get("msg") ?? undefined
  if (originDomain) validateOrigin(originDomain)

  if (operation === "pay") {
    const memoValue = params.get("memo")
    const memoType = params.get("memo_type")
    if (Boolean(memoValue) !== Boolean(memoType)) invalid("memo and memo_type must appear together")
    if (memoType && !["text", "id", "hash", "return"].includes(memoType)) invalid("memo_type is unsupported")
    const options: PaymentUriOptions = {
      destination: params.get("destination") ?? "",
      amount: params.get("amount") ?? undefined,
      assetCode: params.get("asset_code") ?? undefined,
      assetIssuer: params.get("asset_issuer") ?? undefined,
      memo: memoValue && memoType ? { type: memoType as Sep7Memo["type"], value: memoValue } : undefined,
      message, originDomain, signature,
    }
    createPaymentUri(options)
    return { operation: "pay", originVerified: false, ...options }
  }
  if (operation === "tx") {
    const options: TransactionUriOptions = {
      xdr: params.get("xdr") ?? "",
      message, originDomain, signature,
    }
    createTransactionUri(options)
    return { operation: "tx", originVerified: false, ...options }
  }
  return invalid("operation must be pay or tx")
}
