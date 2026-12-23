import {
  Address as StellarAddress,
  xdr,
} from "@stellar/stellar-sdk"
import { createStellarError } from "../errors"
import { simulateContractCall, isValidContractId } from "./soroban"
import type { NetworkConfig, TokenBalance, TokenMetadata } from "../types"

export interface TokenReadOptions {
  contractId: string
}

export interface TokenBalanceReadOptions extends TokenReadOptions {
  /** The account whose balance to read. Defaults to the connected wallet when used via the hook. */
  address: string
}

export interface TokenAllowanceReadOptions extends TokenReadOptions {
  owner: string
  spender: string
}

/** SEP-41 method names every token contract shares. */
export const TOKEN_METHODS = {
  balance: "balance",
  decimals: "decimals",
  symbol: "symbol",
  name: "name",
  allowance: "allowance",
  transfer: "transfer",
  approve: "approve",
} as const

/** How long metadata (name, symbol, decimals) is cached relative to the balance. */
export const TOKEN_METADATA_STALE_TIME = 10 * 60 * 1000 // 10 minutes

function toAddressScVal(address: string): xdr.ScVal {
  return new StellarAddress(address).toScVal()
}

function toAmountScVal(amount: bigint): xdr.ScVal {
  // SEP-41 amounts are signed 128-bit integers.
  return xdr.ScVal.scvI128(amount)
}

function toScValArgs(args: unknown[]): xdr.ScVal[] {
  return args.map((arg, index) => {
    if (arg instanceof xdr.ScVal) return arg
    if (typeof arg === "string") return toAddressScVal(arg)
    if (typeof arg === "bigint") return toAmountScVal(arg)
    throw new Error(
      `Token argument ${index} has unsupported type ${typeof arg}. ` +
        "Pass an xdr.ScVal, an address string, or a bigint amount."
    )
  })
}

async function readTokenField<T>(
  networkConfig: Pick<NetworkConfig, "sorobanUrl" | "networkPassphrase">,
  options: TokenReadOptions & { method: string; args?: unknown[] }
): Promise<T> {
  const { contractId, method, args = [] } = options

  if (!isValidContractId(contractId)) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid contract ID "${contractId}". Must be a C-prefixed 56-character Stellar address.`
    )
  }

  return simulateContractCall<T>(networkConfig, {
    contractId,
    method,
    args: toScValArgs(args),
  })
}

/** Reads the token's `decimals` (the number of decimal places the raw amount uses). */
export async function readTokenDecimals(
  networkConfig: Pick<NetworkConfig, "sorobanUrl" | "networkPassphrase">,
  options: TokenReadOptions
): Promise<number> {
  return readTokenField(networkConfig, { ...options, method: TOKEN_METHODS.decimals, args: [] })
}

/** Reads the token's `symbol`. */
export async function readTokenSymbol(
  networkConfig: Pick<NetworkConfig, "sorobanUrl" | "networkPassphrase">,
  options: TokenReadOptions
): Promise<string> {
  return readTokenField(networkConfig, { ...options, method: TOKEN_METHODS.symbol, args: [] })
}

/** Reads the token's `name` (optional in SEP-41, but commonly implemented). */
export async function readTokenName(
  networkConfig: Pick<NetworkConfig, "sorobanUrl" | "networkPassphrase">,
  options: TokenReadOptions
): Promise<string> {
  return readTokenField(networkConfig, { ...options, method: TOKEN_METHODS.name, args: [] })
}

/** Reads the balance of `address` as a raw bigint in the token's smallest unit. */
export async function readTokenBalance(
  networkConfig: Pick<NetworkConfig, "sorobanUrl" | "networkPassphrase">,
  options: TokenBalanceReadOptions
): Promise<bigint> {
  return readTokenField(networkConfig, {
    ...options,
    method: TOKEN_METHODS.balance,
    args: [options.address],
  })
}

/** Reads the allowance `spender` may transfer on behalf of `owner`, as a raw bigint. */
export async function readTokenAllowance(
  networkConfig: Pick<NetworkConfig, "sorobanUrl" | "networkPassphrase">,
  options: TokenAllowanceReadOptions
): Promise<bigint> {
  return readTokenField(networkConfig, {
    ...options,
    method: TOKEN_METHODS.allowance,
    args: [options.owner, options.spender],
  })
}

/**
 * Reads the token's name, symbol and decimals in parallel.
 *
 * `symbol` and `decimals` are required by SEP-41, so a contract that cannot
 * answer them is treated as not-a-token and a clear error is thrown. `name`
 * is optional and falls back to the symbol when the contract omits it.
 *
 * Name, symbol and decimals change rarely, so callers should cache them longer
 * than the balance (see {@link TOKEN_METADATA_STALE_TIME}).
 *
 * @throws {StellarError} `SIMULATION_FAILED` when the contract is not a SEP-41 token.
 */
export async function readTokenMetadata(
  networkConfig: Pick<NetworkConfig, "sorobanUrl" | "networkPassphrase">,
  options: TokenReadOptions
): Promise<TokenMetadata> {
  let symbol: string
  let decimals: number
  try {
    ;[symbol, decimals] = await Promise.all([
      readTokenSymbol(networkConfig, options),
      readTokenDecimals(networkConfig, options),
    ])
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    throw createStellarError(
      "SIMULATION_FAILED",
      `Contract "${options.contractId}" does not appear to be a SEP-41 token ` +
        `(could not read symbol/decimals): ${message}`
    )
  }

  let name = symbol
  try {
    name = await readTokenName(networkConfig, options)
  } catch {
    name = symbol
  }

  return { name, symbol, decimals }
}

/**
 * Formats a raw token balance into a human-readable decimal string.
 *
 * No floating-point arithmetic is used, so very large values and edge cases
 * like 0, 7 and 18 decimals are exact.
 *
 * @example
 * formatBalance(1234567n, 7)   // "1.234567"
 * formatBalance(0n, 18)        // "0.000000000000000000"
 * formatBalance(5n, 0)         // "5"
 */
export function formatBalance(raw: bigint, decimals: number): string {
  if (decimals === 0) return raw.toString()
  const sign = raw < 0 ? "-" : ""
  const value = raw < 0 ? -raw : raw
  const divisor = 10n ** BigInt(decimals)
  const whole = value / divisor
  const fraction = (value % divisor).toString().padStart(decimals, "0")
  return `${sign}${whole}.${fraction}`
}

/**
 * Parses a human-readable amount string into a raw bigint in the token's
 * smallest unit, the inverse of {@link formatBalance}.
 *
 * @example
 * parseBalance("1.234567", 7)  // 1234567n
 * parseBalance("10", 18)       // 10000000000000000000n
 */
export function parseBalance(formatted: string, decimals: number): bigint {
  const sign = formatted.startsWith("-") ? -1n : 1n
  const value = formatted.startsWith("-") ? formatted.slice(1) : formatted
  const [whole, fraction = ""] = value.split(".")
  const padded = (fraction + "0".repeat(decimals)).slice(0, decimals)
  const wholePart = whole.length > 0 ? BigInt(whole) : 0n
  const fractionPart = padded.length > 0 ? BigInt(padded) : 0n
  return sign * (wholePart * (10n ** BigInt(decimals)) + fractionPart)
}

/** Cache key segment builders used by {@link useToken} and by cache invalidation after a transfer. */

export function tokenBalanceKey(
  sorobanUrl: string,
  network: string,
  contractId: string,
  address: string
): readonly unknown[] {
  return ["token", "balance", sorobanUrl, network, contractId, address] as const
}

export function tokenMetadataKey(
  sorobanUrl: string,
  network: string,
  contractId: string
): readonly unknown[] {
  return ["token", "metadata", sorobanUrl, network, contractId] as const
}

/**
 * Converts a human-readable amount string into the `xdr.ScVal` a SEP-41
 * `transfer`/`approve` call expects for its `amount` argument.
 */
export function toTokenAmountScVal(amount: string, decimals: number): xdr.ScVal {
  return toAmountScVal(parseBalance(amount, decimals))
}

/** Converts an address string into the `xdr.ScVal` a SEP-41 call expects. */
export function toTokenAddressScVal(address: string): xdr.ScVal {
  return toAddressScVal(address)
}
