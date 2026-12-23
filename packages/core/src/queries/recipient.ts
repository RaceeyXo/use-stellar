import { MuxedAccount, StrKey } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors"
import { fetchFederationLookup, validateFederationAddress } from "./federation"
import { fetchAccountExists } from "./account"
import { isValidContractId } from "./soroban"
import type {
  FederationRecord,
  MemoInput,
  NetworkConfig,
  RecipientKind,
  ResolvedRecipient,
} from "../types"

/**
 * Detects what kind of recipient `input` is, without any network request.
 * Checksums are verified, so a G... address with a typo is `invalid`.
 */
export function detectRecipientKind(input: string): RecipientKind {
  const value = input.trim()
  if (StrKey.isValidEd25519PublicKey(value)) return "account"
  if (StrKey.isValidMed25519PublicKey(value)) return "muxed"
  if (isValidContractId(value)) return "contract"
  if (!validateFederationAddress(value)) return "federated"
  return "invalid"
}

/**
 * Converts a SEP-2 federation memo into the {@link MemoInput} `sendPayment`
 * takes. SEP-2 sends a hash memo as base64; `MemoInput` wants hex.
 */
export function federationMemo(record: FederationRecord): MemoInput | undefined {
  const { memo, memoType } = record
  if (memo === undefined || memo === "") return undefined
  switch (memoType) {
    case "id":
      return { type: "id", value: memo }
    case "hash": {
      const binary = atob(memo)
      let hex = ""
      for (let i = 0; i < binary.length; i++) {
        hex += binary.charCodeAt(i).toString(16).padStart(2, "0")
      }
      return { type: "hash", value: hex }
    }
    case "text":
    case undefined:
      return { type: "text", value: memo }
    default:
      throw createStellarError(
        "INVALID_MEMO",
        `The federation server returned an unsupported memo type "${memoType}".`
      )
  }
}

/**
 * Resolves anything a user might paste into a "send to" field into the
 * destination, memo and existence `sendPayment` needs.
 *
 * - G... addresses pass through.
 * - M... addresses pass through; `accountId` is the account behind them.
 * - `name*domain` addresses are looked up over SEP-2, and the memo the
 *   federation server asks for is returned with its type.
 * - C... contract addresses throw `VALIDATION_ERROR`: a classic payment cannot
 *   be sent to a contract.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for a contract or unrecognised
 *         input, `INVALID_MEMO` for an unusable federation memo, and the
 *         federation or Horizon error when a lookup fails.
 */
export async function resolveRecipient(
  networkConfig: NetworkConfig,
  params: { input: string },
  options: { signal?: AbortSignal } = {}
): Promise<ResolvedRecipient> {
  const input = params.input.trim()
  const kind = detectRecipientKind(input)

  if (kind === "contract") {
    throw createStellarError(
      "VALIDATION_ERROR",
      `${input} is a contract address. A classic payment cannot be sent to a contract. ` +
        "Call the contract with useSorobanWrite instead."
    )
  }
  if (kind === "invalid") {
    throw createStellarError(
      "VALIDATION_ERROR",
      "Not a Stellar address. Enter a G... or M... address, or a federated name like name*domain.com."
    )
  }

  let destination = input
  let accountId = input
  let memo: MemoInput | undefined

  if (kind === "muxed") {
    accountId = MuxedAccount.fromAddress(input, "0").baseAccount().accountId()
  } else if (kind === "federated") {
    const record = await fetchFederationLookup({ address: input }, options)
    const resolvedKind = detectRecipientKind(record.accountId)
    if (resolvedKind !== "account" && resolvedKind !== "muxed") {
      throw createStellarError(
        "VALIDATION_ERROR",
        `The federation server for ${input} returned "${record.accountId}", which is not an account address.`
      )
    }
    destination = record.accountId
    accountId =
      resolvedKind === "muxed"
        ? MuxedAccount.fromAddress(record.accountId, "0").baseAccount().accountId()
        : record.accountId
    memo = federationMemo(record)
  }

  const { exists } = await fetchAccountExists(networkConfig, { address: accountId }, options)

  return { input, kind, destination, accountId, ...(memo ? { memo } : {}), exists }
}
