/**
 * Builds the parameters `@trezor/connect`'s `stellarSignTransaction` accepts,
 * for both Connect majors (#744):
 *
 * - Connect 10 takes the transaction as XDR (`{ path, xdrBase64, testnet }`)
 *   for the public network and testnet. That form covers every operation the
 *   firmware supports, Soroban included.
 * - Connect 9, and Connect 10 on any other network, take a parsed transaction
 *   (`{ path, networkPassphrase, transaction }`). Trezor's helper for this,
 *   `@trezor/connect-plugin-stellar`, peers SDK 13 and reads Buffers and the
 *   old XDR API, so it cannot read an SDK 17 transaction; this is a port of it
 *   to SDK 17, checked against Connect 9's own schema in the tests.
 */
import { Asset, Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk"
import type { Memo, Operation, Transaction, xdr } from "@stellar/stellar-sdk"
import { bytesToHex } from "../utils/bytes"
import { WalletAdapterError } from "./types"

/** Connect's enum values (`PROTO.StellarAssetType`, `StellarMemoType`, `StellarSignerType`). */
const ASSET_TYPE = { native: 0, credit_alphanum4: 1, credit_alphanum12: 2 } as const
const MEMO_TYPE = { none: 0, text: 1, id: 2, hash: 3, return: 4 } as const
const SIGNER_TYPE = { account: 0, preAuthTx: 1, sha256Hash: 2 } as const

/** Operations the Trezor firmware signs through the parsed form. */
const SUPPORTED_OPERATIONS = new Set([
  "createAccount",
  "payment",
  "pathPaymentStrictReceive",
  "pathPaymentStrictSend",
  "createPassiveSellOffer",
  "manageSellOffer",
  "manageBuyOffer",
  "setOptions",
  "changeTrust",
  "allowTrust",
  "accountMerge",
  "inflation",
  "manageData",
  "bumpSequence",
  "claimClaimableBalance",
])

export interface TrezorAsset {
  type: number
  code?: string
  issuer?: string
}

export type TrezorOperation = { type: string; source?: string } & Record<string, unknown>

export interface TrezorParsedTransaction {
  source: string
  fee: number
  sequence: string
  timebounds?: { minTime: number; maxTime: number }
  memo?: { type: number; id?: string; text?: string; hash?: string }
  operations: TrezorOperation[]
}

/** The Connect majors the adapter supports. */
export type TrezorConnectMajor = 9 | 10

export type TrezorSignParams =
  | { path: string; xdrBase64: string; testnet: boolean }
  | { path: string; networkPassphrase: string; transaction: TrezorParsedTransaction }

/**
 * Chooses the request shape for `stellarSignTransaction`.
 *
 * @param connectMajor - The loaded Connect's major version (10 accepts `xdrBase64`).
 * @throws {WalletAdapterError} `wallet_sign_failed` for a transaction the
 *   parsed form cannot carry (a fee bump, or an operation the firmware lacks).
 */
export function trezorSignParams(
  path: string,
  xdrBase64: string,
  networkPassphrase: string,
  connectMajor: TrezorConnectMajor
): TrezorSignParams {
  if (
    connectMajor >= 10 &&
    (networkPassphrase === Networks.PUBLIC || networkPassphrase === Networks.TESTNET)
  ) {
    return { path, xdrBase64, testnet: networkPassphrase === Networks.TESTNET }
  }
  const parsed = TransactionBuilder.fromXdr(xdrBase64, networkPassphrase)
  if (!("operations" in parsed) || "innerTransaction" in parsed) {
    throw unsupported(
      "Trezor cannot sign a fee-bump transaction through this version of Trezor Connect."
    )
  }
  return {
    path,
    networkPassphrase,
    transaction: toTrezorTransaction(parsed as Transaction, connectMajor),
  }
}

/** Converts an SDK 17 transaction to Connect's parsed form. */
export function toTrezorTransaction(
  transaction: Transaction,
  connectMajor: TrezorConnectMajor = 10
): TrezorParsedTransaction {
  const xdrOperations = transaction.tx.operations as unknown as xdr.Operation[]
  return {
    source: transaction.source,
    fee: Number.parseInt(transaction.fee, 10),
    sequence: transaction.sequence,
    memo: toTrezorMemo(transaction.memo),
    timebounds: transaction.timeBounds
      ? {
          minTime: Number.parseInt(transaction.timeBounds.minTime, 10),
          maxTime: Number.parseInt(transaction.timeBounds.maxTime, 10),
        }
      : undefined,
    operations: transaction.operations.map((operation, index) =>
      toTrezorOperation(operation, xdrOperations[index], connectMajor)
    ),
  }
}

function toTrezorOperation(
  operation: Operation,
  xdrOperation: xdr.Operation | undefined,
  connectMajor: TrezorConnectMajor
): TrezorOperation {
  const op = operation as unknown as Record<string, unknown> & { type: string; source?: string }
  if (!SUPPORTED_OPERATIONS.has(op.type)) {
    throw unsupported(
      `Trezor cannot sign \`${op.type}\` operations through this version of Trezor Connect. ` +
        "Trezor Connect 10 signs them on the public network and testnet."
    )
  }

  const out: TrezorOperation = { type: op.type }
  if (op.source) out.source = op.source

  switch (op.type) {
    case "createAccount":
      return { ...out, destination: op.destination, startingBalance: stroops(op.startingBalance) }
    case "payment":
      return {
        ...out,
        destination: op.destination,
        asset: toTrezorAsset(op.asset),
        amount: stroops(op.amount),
      }
    case "pathPaymentStrictReceive":
      return {
        ...out,
        sendAsset: toTrezorAsset(op.sendAsset),
        sendMax: stroops(op.sendMax),
        destination: op.destination,
        destAsset: toTrezorAsset(op.destAsset),
        destAmount: stroops(op.destAmount),
        path: (op.path as Asset[]).map(toTrezorAsset),
      }
    case "pathPaymentStrictSend":
      return {
        ...out,
        sendAsset: toTrezorAsset(op.sendAsset),
        sendAmount: stroops(op.sendAmount),
        destination: op.destination,
        destAsset: toTrezorAsset(op.destAsset),
        destMin: stroops(op.destMin),
        path: (op.path as Asset[]).map(toTrezorAsset),
      }
    case "createPassiveSellOffer":
      return {
        ...out,
        selling: toTrezorAsset(op.selling),
        buying: toTrezorAsset(op.buying),
        amount: stroops(op.amount),
        price: xdrPrice(xdrOperation),
      }
    case "manageSellOffer":
      return {
        ...out,
        selling: toTrezorAsset(op.selling),
        buying: toTrezorAsset(op.buying),
        amount: stroops(op.amount),
        price: xdrPrice(xdrOperation),
        offerId: String(op.offerId),
      }
    case "manageBuyOffer":
      return {
        ...out,
        selling: toTrezorAsset(op.selling),
        buying: toTrezorAsset(op.buying),
        // Connect names the bought amount `amount`.
        amount: stroops(op.buyAmount),
        price: xdrPrice(xdrOperation),
        offerId: String(op.offerId),
      }
    case "setOptions": {
      const options: TrezorOperation = { ...out }
      for (const key of [
        "inflationDest",
        "clearFlags",
        "setFlags",
        "masterWeight",
        "lowThreshold",
        "medThreshold",
        "highThreshold",
        "homeDomain",
      ]) {
        if (op[key] !== undefined) options[key] = op[key]
      }
      if (op.signer) options.signer = toTrezorSigner(op.signer as Record<string, unknown>)
      return options
    }
    case "changeTrust":
      if (!(op.line instanceof Asset)) {
        throw unsupported(
          "Trezor cannot sign a liquidity pool trustline through this version of Trezor Connect."
        )
      }
      return { ...out, line: toTrezorAsset(op.line), limit: stroops(op.limit) }
    case "allowTrust": {
      const assetCode = String(op.assetCode)
      const allow = {
        ...out,
        trustor: op.trustor,
        assetCode,
        assetType:
          assetCode.length <= 4 ? ASSET_TYPE.credit_alphanum4 : ASSET_TYPE.credit_alphanum12,
      }
      // Connect 10 takes the authorization level as a number (0, 1, or 2 for
      // "maintain liabilities"); Connect 9 takes a boolean and has no level 2.
      if (connectMajor >= 10) return { ...allow, authorize: Number(op.authorize ?? 0) }
      if (op.authorize !== 0 && op.authorize !== 1 && typeof op.authorize !== "boolean") {
        throw unsupported(
          "Trezor Connect 9 cannot sign an allowTrust that authorizes only to maintain liabilities; Trezor Connect 10 can."
        )
      }
      return { ...allow, authorize: Boolean(op.authorize) }
    }
    case "accountMerge":
      return { ...out, destination: op.destination }
    case "inflation":
      return out
    case "manageData":
      return {
        ...out,
        name: op.name,
        ...(op.value ? { value: bytesToHex(op.value as Uint8Array) } : {}),
      }
    case "bumpSequence":
      return { ...out, bumpTo: String(op.bumpTo) }
    case "claimClaimableBalance":
      return { ...out, balanceId: op.balanceId }
  }
  /* istanbul ignore next -- every supported type returns above */
  throw unsupported(`Trezor cannot sign \`${op.type}\` operations.`)
}

function toTrezorAsset(value: unknown): TrezorAsset {
  const asset = value as Asset
  if (asset.isNative()) return { type: ASSET_TYPE.native, code: "XLM" }
  return {
    type: ASSET_TYPE[asset.getAssetType() as "credit_alphanum4" | "credit_alphanum12"],
    code: asset.getCode(),
    issuer: asset.getIssuer(),
  }
}

function toTrezorSigner(signer: Record<string, unknown>): {
  type: number
  key: string
  weight?: number
} {
  const weight = signer.weight as number | undefined
  if (typeof signer.ed25519PublicKey === "string") {
    return {
      type: SIGNER_TYPE.account,
      key: bytesToHex(Keypair.fromPublicKey(signer.ed25519PublicKey).rawPublicKey()),
      weight,
    }
  }
  if (signer.preAuthTx instanceof Uint8Array) {
    return { type: SIGNER_TYPE.preAuthTx, key: bytesToHex(signer.preAuthTx), weight }
  }
  if (signer.sha256Hash instanceof Uint8Array) {
    return { type: SIGNER_TYPE.sha256Hash, key: bytesToHex(signer.sha256Hash), weight }
  }
  throw unsupported(
    "Trezor cannot add a signed-payload signer through this version of Trezor Connect."
  )
}

function toTrezorMemo(memo: Memo): TrezorParsedTransaction["memo"] {
  const value = memo.value as unknown
  switch (memo.type) {
    case "text":
      return {
        type: MEMO_TYPE.text,
        text: value instanceof Uint8Array ? new TextDecoder().decode(value) : String(value),
      }
    case "id":
      return { type: MEMO_TYPE.id, id: String(value) }
    case "hash":
      return { type: MEMO_TYPE.hash, hash: bytesToHex(value as Uint8Array) }
    case "return":
      return { type: MEMO_TYPE.return, hash: bytesToHex(value as Uint8Array) }
    default:
      return { type: MEMO_TYPE.none }
  }
}

/** The exact price fraction, read from the XDR (the decoded operation only has a decimal). */
function xdrPrice(operation: xdr.Operation | undefined): { n: number; d: number } {
  const body = operation?.body as unknown as Record<
    string,
    { price?: { n: number; d: number } }
  > & {
    type: string
  }
  const price = body?.[`${body.type}Op`]?.price
  if (!price) throw unsupported("Trezor: could not read the offer price from the transaction.")
  return { n: price.n, d: price.d }
}

/** A 7-decimal amount string ("1.5000000") as whole stroops ("15000000"). */
function stroops(value: unknown): string {
  const [whole, fraction = ""] = String(value).split(".")
  return (
    BigInt(whole) * 10_000_000n +
    BigInt(fraction.padEnd(7, "0").slice(0, 7) || "0")
  ).toString()
}

function unsupported(message: string): WalletAdapterError {
  return new WalletAdapterError("wallet_sign_failed", message)
}
