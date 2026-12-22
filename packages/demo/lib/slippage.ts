// Slippage maths for the swap page, in integers so no floating-point drift.

const STROOPS = BigInt(10_000_000)
const BASIS_POINTS = BigInt(10_000)

/** "1.5" → basis points (150), or null. At most 2 decimals, below 100%. */
export function percentToBasisPoints(percent: string): bigint | null {
  const match = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(percent.trim())
  if (!match) return null
  return BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? "").padEnd(2, "0"))
}

/**
 * The least the swap may deliver: `amount × (1 − slippage)`, rounded down to a
 * stroop. Integer arithmetic only, so no floating-point drift.
 */
export function minimumReceived(amount: string, basisPoints: bigint): string | null {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount)
  if (!match || basisPoints < BigInt(0) || basisPoints >= BASIS_POINTS) return null
  const stroops = BigInt(match[1]) * STROOPS + BigInt((match[2] ?? "").padEnd(7, "0"))
  const minimum = (stroops * (BASIS_POINTS - basisPoints)) / BASIS_POINTS
  if (minimum <= BigInt(0)) return null
  return `${minimum / STROOPS}.${(minimum % STROOPS).toString().padStart(7, "0")}`
}
