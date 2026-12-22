/**
 * SEP-7 payment and transaction links (`web+stellar:pay?…`, `web+stellar:tx?…`).
 *
 * Pure functions: no network, no QR dependency. A parsed link is untrusted
 * input — {@link parseStellarUri} validates every field and always reports
 * `originVerified: false`. Check the `origin_domain` signature with
 * {@link verifyStellarUriSignature} (pure, you supply the key) or
 * {@link verifyStellarUriOrigin} (fetches the domain's stellar.toml).
 *
 * @see https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0007.md
 */
import { Keypair, StrKey, StellarToml, xdr } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors"

export const SEP7_SCHEME = "web+stellar:"
/** SEP-7 caps `msg` at 300 characters. */
export const SEP7_MAX_MESSAGE_LENGTH = 300

/**
 * A memo for a payment link. `hash` and `return` take 32 bytes as 64 hex
 * characters; the link carries them base64-encoded, as SEP-7 requires.
 */
export type Sep7Memo =
  | { type: "text"; value: string }
  | { type: "id"; value: string }
  | { type: "hash" | "return"; value: string }

interface Sep7CommonOptions {
  /** Shown by the wallet; at most 300 characters. */
  message?: string
  /** Network the request is for. Wallets assume the public network when it is missing. */
  networkPassphrase?: string
  /** `https://` URL the wallet POSTs the signed transaction to instead of submitting it. */
  callback?: string
  /** Domain whose stellar.toml `URI_REQUEST_SIGNING_KEY` signs the link. Sign with {@link signStellarUri}. */
  originDomain?: string
}

export interface PaymentUriOptions extends Sep7CommonOptions {
  /** G… account or M… muxed account that receives the payment. */
  destination: string
  /** Positive decimal with up to 7 places. Omit to let the payer choose. */
  amount?: string
  /** Asset code; omit (with `assetIssuer`) for XLM. */
  assetCode?: string
  assetIssuer?: string
  memo?: Sep7Memo
}

export interface TransactionUriOptions extends Sep7CommonOptions {
  /** Base64 `TransactionEnvelope` XDR. */
  xdr: string
  /** SEP-11 Txrep fields the wallet should ask the user to fill in. */
  replace?: string
  /** Account that should sign the transaction. */
  pubkey?: string
}

interface ParsedOrigin {
  originDomain?: string
  signature?: string
  /** Always `false`: parsing never checks the signature. */
  originVerified: false
}

export type ParsedPaymentUri = { operation: "pay" } & PaymentUriOptions & ParsedOrigin
export type ParsedTransactionUri = { operation: "tx" } & TransactionUriOptions & ParsedOrigin
export type ParsedStellarUri = ParsedPaymentUri | ParsedTransactionUri

// ── Validation ──────────────────────────────────────────────────────────────

const MAX_STROOPS = 9_223_372_036_854_775_807n
const MAX_UINT64 = 18_446_744_073_709_551_615n
const MEMO_TYPES = {
  text: "MEMO_TEXT",
  id: "MEMO_ID",
  hash: "MEMO_HASH",
  return: "MEMO_RETURN",
} as const
const PAY_PARAMS = [
  "destination",
  "amount",
  "asset_code",
  "asset_issuer",
  "memo",
  "memo_type",
] as const
const TX_PARAMS = ["xdr", "replace", "pubkey"] as const
const COMMON_PARAMS = [
  "callback",
  "msg",
  "network_passphrase",
  "origin_domain",
  "signature",
] as const

function invalid(message: string): never {
  throw createStellarError("VALIDATION_ERROR", `Invalid SEP-7 link: ${message}`)
}

function validateAccount(address: string, field: string, allowMuxed: boolean): void {
  const ok =
    StrKey.isValidEd25519PublicKey(address) ||
    (allowMuxed && StrKey.isValidMed25519PublicKey(address))
  if (!ok) invalid(`${field} must be a valid Stellar ${allowMuxed ? "account" : "public key"}`)
}

function validateAmount(amount: string): void {
  const match = /^(\d{1,19})(?:\.(\d{1,7}))?$/.exec(amount)
  if (!match) invalid("amount must be a decimal with at most seven fractional digits")
  const stroops = BigInt(match[1]) * 10_000_000n + BigInt((match[2] ?? "").padEnd(7, "0"))
  if (stroops <= 0n) invalid("amount must be greater than zero")
  if (stroops > MAX_STROOPS) invalid("amount is larger than Stellar allows")
}

function validateMemo(memo: Sep7Memo): void {
  switch (memo.type) {
    case "text":
      if (utf8Bytes(memo.value).length > 28) invalid("a text memo is at most 28 bytes")
      return
    case "id":
      if (!/^\d{1,20}$/.test(memo.value) || BigInt(memo.value) > MAX_UINT64) {
        invalid("an id memo must be an unsigned 64-bit integer")
      }
      return
    case "hash":
    case "return":
      if (!/^[0-9a-fA-F]{64}$/.test(memo.value)) {
        invalid(`a ${memo.type} memo must be 32 bytes (64 hex characters)`)
      }
      return
    default:
      invalid("memo type must be text, id, hash or return")
  }
}

/** A fully qualified domain name, without scheme, port or path. */
function validateDomain(domain: string): void {
  const label = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/i
  const labels = domain.split(".")
  if (domain.length > 253 || labels.length < 2 || !labels.every(part => label.test(part))) {
    invalid("origin_domain must be a fully qualified domain name")
  }
}

function validateCommon(options: Sep7CommonOptions): void {
  if (options.message !== undefined && options.message.length > SEP7_MAX_MESSAGE_LENGTH) {
    invalid(`msg is at most ${SEP7_MAX_MESSAGE_LENGTH} characters`)
  }
  if (options.networkPassphrase !== undefined && !options.networkPassphrase.trim()) {
    invalid("network_passphrase cannot be empty")
  }
  if (options.callback !== undefined) {
    let url: URL | null = null
    try {
      url = new URL(options.callback)
    } catch {
      url = null
    }
    if (!url || url.protocol !== "https:") invalid("callback must be an https:// URL")
  }
  if (options.originDomain !== undefined) validateDomain(options.originDomain)
}

function validatePayment(options: PaymentUriOptions): void {
  validateAccount(options.destination, "destination", true)
  if (options.amount !== undefined) validateAmount(options.amount)
  if ((options.assetCode === undefined) !== (options.assetIssuer === undefined)) {
    invalid("asset_code and asset_issuer go together; omit both for XLM")
  }
  if (options.assetCode !== undefined && options.assetIssuer !== undefined) {
    if (!/^[a-zA-Z0-9]{1,12}$/.test(options.assetCode)) invalid("asset_code is not a valid code")
    validateAccount(options.assetIssuer, "asset_issuer", false)
  }
  if (options.memo) validateMemo(options.memo)
  validateCommon(options)
}

function validateTransaction(options: TransactionUriOptions): void {
  try {
    xdr.TransactionEnvelope.fromXDR(options.xdr, "base64")
  } catch {
    invalid("xdr is not a base64 transaction envelope")
  }
  if (options.pubkey !== undefined) validateAccount(options.pubkey, "pubkey", false)
  if (options.replace !== undefined && !options.replace.trim()) invalid("replace cannot be empty")
  validateCommon(options)
}

// ── Building ────────────────────────────────────────────────────────────────

/** Percent-encodes every reserved character, so `+` and spaces survive any decoder. */
function encode(params: Array<[string, string | undefined]>): string {
  return params
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&")
}

function commonParams(options: Sep7CommonOptions): Array<[string, string | undefined]> {
  return [
    ["callback", options.callback === undefined ? undefined : `url:${options.callback}`],
    ["msg", options.message],
    ["network_passphrase", options.networkPassphrase],
    ["origin_domain", options.originDomain],
  ]
}

/** Builds a `web+stellar:pay` link. Throws `VALIDATION_ERROR` on invalid input. */
export function createPaymentUri(options: PaymentUriOptions): string {
  validatePayment(options)
  const memo = options.memo
  const query = encode([
    ["destination", options.destination],
    ["amount", options.amount],
    ["asset_code", options.assetCode],
    ["asset_issuer", options.assetIssuer],
    ["memo", memo ? memoToUri(memo) : undefined],
    ["memo_type", memo ? MEMO_TYPES[memo.type] : undefined],
    ...commonParams(options),
  ])
  return `${SEP7_SCHEME}pay?${query}`
}

/** Builds a `web+stellar:tx` link. Throws `VALIDATION_ERROR` on invalid input. */
export function createTransactionUri(options: TransactionUriOptions): string {
  validateTransaction(options)
  const query = encode([
    ["xdr", options.xdr],
    ["replace", options.replace],
    ["pubkey", options.pubkey],
    ...commonParams(options),
  ])
  return `${SEP7_SCHEME}tx?${query}`
}

// ── Parsing ─────────────────────────────────────────────────────────────────

/**
 * Reads a `web+stellar:` link. Every field is validated as {@link createPaymentUri}
 * and {@link createTransactionUri} would; anything else throws `VALIDATION_ERROR`.
 * Unknown parameters are ignored, as SEP-7 asks. `originVerified` is always
 * `false`: show the user the details and verify the origin before signing.
 */
export function parseStellarUri(value: string): ParsedStellarUri {
  if (
    typeof value !== "string" ||
    value.slice(0, SEP7_SCHEME.length).toLowerCase() !== SEP7_SCHEME
  ) {
    invalid("the scheme must be web+stellar:")
  }
  const rest = value.slice(SEP7_SCHEME.length)
  const separator = rest.indexOf("?")
  if (separator < 0) invalid("the query string is missing")
  const operation = rest.slice(0, separator)
  if (operation !== "pay" && operation !== "tx") invalid("the operation must be pay or tx")

  const query = rest.slice(separator + 1)
  // URLSearchParams silently keeps broken escapes such as "%E0%A4%A"; refuse them.
  try {
    decodeURIComponent(query)
  } catch {
    invalid("the query string has a broken percent-encoding")
  }
  const params = new URLSearchParams(query)
  const known = [...(operation === "pay" ? PAY_PARAMS : TX_PARAMS), ...COMMON_PARAMS]
  for (const key of known) {
    if (params.getAll(key).length > 1) invalid(`${key} appears more than once`)
  }
  const get = (key: string): string | undefined => params.get(key) ?? undefined

  const callback = get("callback")
  if (callback !== undefined && !callback.startsWith("url:")) {
    invalid("callback must start with url:")
  }
  const signature = get("signature")
  const originDomain = get("origin_domain")
  if (signature !== undefined && originDomain === undefined) {
    invalid("signature needs origin_domain")
  }
  const common: Sep7CommonOptions = {
    message: get("msg"),
    networkPassphrase: get("network_passphrase"),
    callback: callback?.slice("url:".length),
    originDomain,
  }
  const origin: ParsedOrigin = { originDomain, signature, originVerified: false }

  if (operation === "pay") {
    const memoValue = get("memo")
    const memoType = get("memo_type")
    let memo: Sep7Memo | undefined
    if (memoValue !== undefined) memo = memoFromUri(memoValue, memoType ?? "MEMO_TEXT")
    else if (memoType !== undefined) invalid("memo_type needs a memo")
    const payment: PaymentUriOptions = {
      destination: get("destination") ?? "",
      amount: get("amount"),
      assetCode: get("asset_code"),
      assetIssuer: get("asset_issuer"),
      memo,
      ...common,
    }
    validatePayment(payment)
    return withoutUndefined({ operation: "pay", ...payment, ...origin })
  }

  // URLSearchParams reads a raw "+" as a space; base64 XDR never contains spaces.
  const transaction: TransactionUriOptions = {
    xdr: (get("xdr") ?? "").replace(/ /g, "+"),
    replace: get("replace"),
    pubkey: get("pubkey"),
    ...common,
  }
  validateTransaction(transaction)
  return withoutUndefined({ operation: "tx", ...transaction, ...origin })
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T
}

// ── Origin signature ────────────────────────────────────────────────────────

const SIGNATURE_PARAM = /&signature=[^&]*$/

/** The bytes SEP-7 signs: 35 zero bytes, then 4, then the prefixed link without its signature. */
function signaturePayload(uriWithoutSignature: string): Uint8Array {
  const text = utf8Bytes(`stellar.sep.7 - URI Scheme${uriWithoutSignature}`)
  const payload = new Uint8Array(36 + text.length)
  payload[35] = 4
  payload.set(text, 36)
  return payload
}

/**
 * Signs a link built by {@link createPaymentUri} or {@link createTransactionUri}
 * with `origin_domain`, using the key published as `URI_REQUEST_SIGNING_KEY` in
 * that domain's stellar.toml. Run it on your server; never ship the secret.
 */
export function signStellarUri(uri: string, signer: Keypair): string {
  const parsed = parseStellarUri(uri)
  if (!parsed.originDomain) invalid("only a link with origin_domain can be signed")
  if (parsed.signature !== undefined) invalid("the link is already signed")
  const signature = bytesToBase64(signer.sign(signaturePayload(uri) as Buffer))
  return `${uri}&signature=${encodeURIComponent(signature)}`
}

/**
 * Checks a link's `signature` against `signingKey` (the origin domain's
 * `URI_REQUEST_SIGNING_KEY`). `false` for an unsigned, tampered or malformed
 * link — never throws. The signature must be the link's last parameter.
 */
export function verifyStellarUriSignature(uri: string, signingKey: string): boolean {
  try {
    const parsed = parseStellarUri(uri)
    if (!parsed.signature || !parsed.originDomain || !SIGNATURE_PARAM.test(uri)) return false
    const signature = base64ToBytes(parsed.signature)
    if (!signature || signature.length !== 64) return false
    const payload = signaturePayload(uri.replace(SIGNATURE_PARAM, ""))
    return Keypair.fromPublicKey(signingKey).verify(payload as Buffer, signature as Buffer)
  } catch {
    return false
  }
}

export interface VerifyStellarUriOriginOptions {
  /**
   * Returns the domain's `URI_REQUEST_SIGNING_KEY`. Defaults to reading
   * `https://<domain>/.well-known/stellar.toml`.
   */
  resolveSigningKey?: (domain: string) => Promise<string | undefined>
}

/**
 * Fetches the link's `origin_domain` stellar.toml and checks the signature
 * against its `URI_REQUEST_SIGNING_KEY`. Resolves `false` when the link is
 * unsigned, the domain publishes no key, the lookup fails, or the signature
 * does not match. Only show the origin domain to the user when this is `true`.
 */
export async function verifyStellarUriOrigin(
  uri: string,
  options: VerifyStellarUriOriginOptions = {}
): Promise<boolean> {
  let domain: string | undefined
  try {
    domain = parseStellarUri(uri).originDomain
  } catch {
    return false
  }
  if (!domain) return false
  const resolve =
    options.resolveSigningKey ??
    (async (origin: string) => {
      const toml = await StellarToml.Resolver.resolve(origin)
      return typeof toml.URI_REQUEST_SIGNING_KEY === "string"
        ? toml.URI_REQUEST_SIGNING_KEY
        : undefined
    })
  try {
    const key = await resolve(domain)
    return key ? verifyStellarUriSignature(uri, key) : false
  } catch {
    return false
  }
}

// ── Encoding helpers (no Buffer, so they work in every runtime) ─────────────

function memoToUri(memo: Sep7Memo): string {
  if (memo.type === "hash" || memo.type === "return") return bytesToBase64(hexToBytes(memo.value))
  return memo.value
}

function memoFromUri(value: string, type: string): Sep7Memo {
  switch (type) {
    case "MEMO_TEXT":
      return { type: "text", value }
    case "MEMO_ID":
      return { type: "id", value }
    case "MEMO_HASH":
    case "MEMO_RETURN": {
      // A raw "+" in base64 reads back as a space.
      const bytes = base64ToBytes(value.replace(/ /g, "+"))
      if (!bytes || bytes.length !== 32) invalid(`a ${type} memo must be 32 base64-encoded bytes`)
      return { type: type === "MEMO_HASH" ? "hash" : "return", value: bytesToHex(bytes) }
    }
    default:
      invalid("memo_type must be MEMO_TEXT, MEMO_ID, MEMO_HASH or MEMO_RETURN")
  }
}

function utf8Bytes(text: string): Uint8Array {
  const bytes: number[] = []
  for (const char of text) {
    const code = char.codePointAt(0) as number
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63))
    else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63))
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 63),
        0x80 | ((code >> 6) & 63),
        0x80 | (code & 63)
      )
    }
  }
  return Uint8Array.from(bytes)
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

function bytesToBase64(bytes: Uint8Array): string {
  let out = ""
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += BASE64[(n >> 18) & 63] + BASE64[(n >> 12) & 63]
    out += i + 1 < bytes.length ? BASE64[(n >> 6) & 63] : "="
    out += i + 2 < bytes.length ? BASE64[n & 63] : "="
  }
  return out
}

/** Strict base64 (with padding); `null` for anything else. */
function base64ToBytes(text: string): Uint8Array | null {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) return null
  const clean = text.replace(/=+$/, "")
  const bytes: number[] = []
  let buffer = 0
  let bits = 0
  for (const char of clean) {
    buffer = (buffer << 6) | BASE64.indexOf(char)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
    }
  }
  return Uint8Array.from(bytes)
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
}
