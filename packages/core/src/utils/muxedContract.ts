import { StrKey } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors/factory"

/**
 * Muxed contract addresses (CAP-84, Protocol 30, #740).
 *
 * A `W...` address is a contract ID plus a 64-bit ID, written with SEP-23
 * version byte `0xb0`: 32 bytes of contract hash, then the ID as a big-endian
 * u64. It lets one contract (an exchange, custodian or ramp) give each of its
 * customers an address of their own. The network accepts it only as the
 * destination of a Stellar Asset Contract `transfer`, or of a `mint` by the
 * issuer; everywhere else the underlying `C...` contract is what counts.
 */

const U64_MAX = 2n ** 64n - 1n
const CONTRACT_HASH_BYTES = 32

/** A muxed contract address split into its contract and ID. */
export interface MuxedContractAddress {
  /** The underlying contract, a `C...` address. */
  contractId: string
  /** The 64-bit ID, as a decimal string so no precision is lost. */
  id: string
}

/** True for a `W...` muxed contract address with a valid checksum. */
export function isValidMuxedContractAddress(address: unknown): address is string {
  return typeof address === "string" && StrKey.isValidMuxedContract(address)
}

/**
 * Splits a `W...` address into its `C...` contract and its ID.
 *
 * @throws {StellarError} `VALIDATION_ERROR` when `address` is not a valid
 *   muxed contract address.
 */
export function parseMuxedContractAddress(address: string): MuxedContractAddress {
  if (!isValidMuxedContractAddress(address)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `"${address}" is not a muxed contract (W...) address.`
    )
  }
  const raw = StrKey.decodeMuxedContract(address)
  let id = 0n
  for (const byte of raw.subarray(CONTRACT_HASH_BYTES)) id = (id << 8n) | BigInt(byte)
  return {
    contractId: StrKey.encodeContract(raw.subarray(0, CONTRACT_HASH_BYTES)),
    id: id.toString(),
  }
}

/**
 * Builds the `W...` address for a contract and a 64-bit ID.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for an invalid contract ID, or an
 *   ID that is not a whole number from 0 to 2^64 - 1.
 */
export function toMuxedContractAddress(contractId: string, id: string | number | bigint): string {
  if (typeof contractId !== "string" || !StrKey.isValidContract(contractId)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid contract ID "${contractId}". Must be a C-prefixed 56-character Stellar address.`
    )
  }
  let value: bigint
  try {
    if (typeof id === "number" && !Number.isSafeInteger(id)) throw new RangeError()
    if (typeof id === "string" && !/^\d+$/.test(id)) throw new RangeError()
    value = BigInt(id)
  } catch {
    value = -1n
  }
  if (value < 0n || value > U64_MAX) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid muxed ID ${JSON.stringify(String(id))}. Pass a whole number from 0 to ${U64_MAX}.`
    )
  }
  const raw = new Uint8Array(CONTRACT_HASH_BYTES + 8)
  raw.set(StrKey.decodeContract(contractId))
  for (let i = raw.length - 1; i >= CONTRACT_HASH_BYTES; i -= 1) {
    raw[i] = Number(value & 0xffn)
    value >>= 8n
  }
  return StrKey.encodeMuxedContract(raw)
}

/**
 * The address whose state an operation touches: the `C...` contract behind a
 * `W...` address, or any other address unchanged. Use it for cache keys, so a
 * transfer to a muxed contract refreshes that contract's balance.
 */
export function baseContractAddress(address: string): string {
  return isValidMuxedContractAddress(address)
    ? parseMuxedContractAddress(address).contractId
    : address
}
