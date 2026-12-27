import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk"
import { createStellarError, isStellarError } from "../errors"
import { isValidContractId, simulateContractCall } from "./soroban"
import { isValidMuxedContractAddress } from "../utils/muxedContract"
import type { NetworkConfig, TokenMetadata } from "../types"

type TokenNetwork = Pick<NetworkConfig, "sorobanUrl" | "networkPassphrase">

export interface TokenReadOptions {
  /** The SEP-41 token contract (a `C...` address). */
  contractId: string
}

export interface TokenBalanceReadOptions extends TokenReadOptions {
  /** The account or contract whose balance to read. */
  address: string
}

export interface TokenAllowanceReadOptions extends TokenReadOptions {
  owner: string
  spender: string
}

/** How long name, symbol and decimals stay fresh. They change far less often than a balance. */
export const TOKEN_METADATA_STALE_TIME = 10 * 60 * 1000

/** The most decimal places a token may report; more cannot be formatted sensibly. */
const MAX_TOKEN_DECIMALS = 255

const I128_MIN = -(2n ** 127n)
const I128_MAX = 2n ** 127n - 1n

/**
 * A `G...` account or `C...` contract address as the `Address` argument SEP-41
 * methods take. With `allowMuxedContract`, a `W...` muxed contract address is
 * accepted too: the network takes one only as a transfer destination (#740).
 */
export function tokenAddressScVal(
  address: string,
  { allowMuxedContract = false }: { allowMuxedContract?: boolean } = {}
): xdr.ScVal {
  if (isValidMuxedContractAddress(address) && !allowMuxedContract) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `"${address}" is a muxed contract (W...) address, which can only receive a transfer. Pass its C... contract instead.`
    )
  }
  try {
    return new Address(address).toScVal()
  } catch {
    throw createStellarError(
      "VALIDATION_ERROR",
      `"${address}" is not a Stellar account (G...) or contract (C...) address.`
    )
  }
}

/** A raw amount as the `i128` argument SEP-41 methods take. */
export function tokenAmountScVal(amount: bigint): xdr.ScVal {
  if (amount < I128_MIN || amount > I128_MAX) {
    throw createStellarError("VALIDATION_ERROR", `Amount ${amount} does not fit in an i128.`)
  }
  return nativeToScVal(amount, { type: "i128" })
}

function assertContractId(contractId: string): void {
  if (!isValidContractId(contractId)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid contract ID "${contractId}". Must be a C-prefixed 56-character Stellar address.`
    )
  }
}

function assertDecimals(decimals: number): void {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_TOKEN_DECIMALS) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Token decimals must be a whole number from 0 to ${MAX_TOKEN_DECIMALS}, got ${decimals}.`
    )
  }
}

const NOT_A_TOKEN = "does not look like a SEP-41 token"

function notATokenError(contractId: string, detail: string) {
  return createStellarError(
    "SIMULATION_FAILED",
    `Contract "${contractId}" ${NOT_A_TOKEN}: ${detail}`
  )
}

async function readTokenField(
  networkConfig: TokenNetwork,
  contractId: string,
  method: string,
  args: xdr.ScVal[] = []
): Promise<unknown> {
  assertContractId(contractId)
  return simulateContractCall<unknown>(networkConfig, { contractId, method, args })
}

/** An `i128` read as a bigint. A contract that returns anything else is not a token. */
function asAmount(contractId: string, method: string, value: unknown): bigint {
  if (typeof value === "bigint") return value
  throw notATokenError(contractId, `${method}() did not return an i128 amount.`)
}

/** Reads the number of decimal places the token's raw amounts use. */
export async function readTokenDecimals(
  networkConfig: TokenNetwork,
  { contractId }: TokenReadOptions
): Promise<number> {
  const value = await readTokenField(networkConfig, contractId, "decimals")
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_TOKEN_DECIMALS
  ) {
    return value
  }
  throw notATokenError(contractId, "decimals() did not return a whole number.")
}

/** Reads the token's symbol. */
export async function readTokenSymbol(
  networkConfig: TokenNetwork,
  { contractId }: TokenReadOptions
): Promise<string> {
  const value = await readTokenField(networkConfig, contractId, "symbol")
  if (typeof value === "string") return value
  throw notATokenError(contractId, "symbol() did not return a string.")
}

/** Reads the token's name. */
export async function readTokenName(
  networkConfig: TokenNetwork,
  { contractId }: TokenReadOptions
): Promise<string> {
  const value = await readTokenField(networkConfig, contractId, "name")
  if (typeof value === "string") return value
  throw notATokenError(contractId, "name() did not return a string.")
}

/** Reads the balance of `address` in the token's smallest unit. */
export async function readTokenBalance(
  networkConfig: TokenNetwork,
  { contractId, address }: TokenBalanceReadOptions
): Promise<bigint> {
  const value = await readTokenField(networkConfig, contractId, "balance", [
    tokenAddressScVal(address),
  ])
  return asAmount(contractId, "balance", value)
}

/** Reads how much `spender` may still transfer from `owner`, in the token's smallest unit. */
export async function readTokenAllowance(
  networkConfig: TokenNetwork,
  { contractId, owner, spender }: TokenAllowanceReadOptions
): Promise<bigint> {
  const value = await readTokenField(networkConfig, contractId, "allowance", [
    tokenAddressScVal(owner),
    tokenAddressScVal(spender),
  ])
  return asAmount(contractId, "allowance", value)
}

/**
 * Reads the token's name, symbol and decimals.
 *
 * A contract whose `name`, `symbol` or `decimals` call fails in simulation, or
 * returns the wrong type, is reported as not being a SEP-41 token. Network
 * errors are passed through unchanged, so an RPC outage is not mistaken for a
 * contract that is not a token.
 *
 * @throws {StellarError} `SIMULATION_FAILED` when the contract is not a SEP-41 token.
 */
export async function readTokenMetadata(
  networkConfig: TokenNetwork,
  options: TokenReadOptions
): Promise<TokenMetadata> {
  try {
    const [name, symbol, decimals] = await Promise.all([
      readTokenName(networkConfig, options),
      readTokenSymbol(networkConfig, options),
      readTokenDecimals(networkConfig, options),
    ])
    return { name, symbol, decimals }
  } catch (err) {
    if (
      isStellarError(err) &&
      err.code === "SIMULATION_FAILED" &&
      !err.message.includes(NOT_A_TOKEN)
    ) {
      throw notATokenError(options.contractId, err.message)
    }
    throw err
  }
}

/**
 * Formats a raw amount with the token's decimals, using integer arithmetic only,
 * so very large values stay exact. Every decimal place is kept.
 *
 * @example
 * formatTokenAmount(12345678n, 7)  // "1.2345678"
 * formatTokenAmount(0n, 18)        // "0.000000000000000000"
 * formatTokenAmount(5n, 0)         // "5"
 */
export function formatTokenAmount(raw: bigint, decimals: number): string {
  assertDecimals(decimals)
  const sign = raw < 0n ? "-" : ""
  const value = raw < 0n ? -raw : raw
  if (decimals === 0) return `${sign}${value}`
  const divisor = 10n ** BigInt(decimals)
  const fraction = (value % divisor).toString().padStart(decimals, "0")
  return `${sign}${value / divisor}.${fraction}`
}

/**
 * Parses a decimal amount into the token's smallest unit, the inverse of
 * {@link formatTokenAmount}.
 *
 * An amount with more decimal places than the token has is rejected rather
 * than rounded, so a typed amount is never silently changed.
 *
 * @example
 * parseTokenAmount("1.5", 7)   // 15000000n
 * parseTokenAmount("10", 18)   // 10000000000000000000n
 *
 * @throws {StellarError} `VALIDATION_ERROR` for anything that is not a plain decimal number.
 */
export function parseTokenAmount(amount: string, decimals: number): bigint {
  assertDecimals(decimals)
  const match = /^(-)?(\d*)(?:\.(\d*))?$/.exec(amount.trim())
  if (!match || (match[2] === "" && !match[3])) {
    throw createStellarError("VALIDATION_ERROR", `"${amount}" is not a decimal amount.`)
  }
  const [, minus, whole, fraction = ""] = match
  if (fraction.length > decimals) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `"${amount}" has ${fraction.length} decimal places, but this token has ${decimals}.`
    )
  }
  const raw =
    BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0")
  return minus ? -raw : raw
}
