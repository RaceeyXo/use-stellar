import { xdr } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors/factory"

/**
 * Ledger time (CAP-88, Protocol 30, #742).
 *
 * Ledgers close about every five seconds today, but that is an observation,
 * not a rule: CAP-88 gives each ledger a millisecond close time so they can
 * close less than a second apart. Every on-chain use of time (time bounds,
 * `minSeqAge`, claimable balance predicates, Soroban timestamps) stays in
 * whole seconds. Code here never assumes a ledger lasts a second or more;
 * where a duration has to become a ledger count, it says it is an estimate
 * and takes the observed close time when the caller has one.
 */

/** The estimated time between ledgers, in milliseconds. An estimate, not a protocol constant. */
export const ESTIMATED_LEDGER_CLOSE_MS = 5_000

/**
 * Roughly how many ledgers close in `durationMs`, rounded up so a validity
 * window is never shorter than asked. Pass `ledgerCloseMs` from the
 * network's recent ledgers when you have it; it defaults to
 * {@link ESTIMATED_LEDGER_CLOSE_MS}.
 *
 * @throws {StellarError} `VALIDATION_ERROR` for a negative duration or a
 *   close time that is not a positive number of milliseconds.
 */
export function estimateLedgers(
  durationMs: number,
  { ledgerCloseMs = ESTIMATED_LEDGER_CLOSE_MS }: { ledgerCloseMs?: number } = {}
): number {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw createStellarError("VALIDATION_ERROR", `Invalid duration ${durationMs} ms.`)
  }
  if (!Number.isFinite(ledgerCloseMs) || ledgerCloseMs <= 0) {
    throw createStellarError(
      "VALIDATION_ERROR",
      `Invalid ledger close time ${ledgerCloseMs} ms. Pass a positive number of milliseconds.`
    )
  }
  return Math.ceil(durationMs / ledgerCloseMs)
}

/**
 * A ledger's close time in milliseconds since the Unix epoch. From Protocol
 * 30 a ledger records it exactly (the CAP-88 `closeTimeMs` arms of
 * `StellarValue.ext`); before that, only whole seconds exist, so this is
 * `closeTime * 1000`.
 *
 * Accepts the `StellarValue` (`header.scpValue`), the `LedgerHeader`, or the
 * base64 XDR of a `LedgerHeader`, such as the `headerXdr` RPC `getLedgers`
 * returns.
 */
export function ledgerCloseTimeMs(value: xdr.StellarValue | xdr.LedgerHeader | string): bigint {
  const header = typeof value === "string" ? xdr.LedgerHeader.fromXdr(value, "base64") : value
  const stellarValue = "scpValue" in header ? header.scpValue : header
  const { ext } = stellarValue
  if (ext.type === "stellarValueSignedMs") return BigInt(ext.signedMsValue.closeTimeMs)
  if (ext.type === "stellarValueEmptyTxSetMs") return BigInt(ext.proposedMsValue.closeTimeMs)
  return BigInt(stellarValue.closeTime) * 1000n
}
