import { Memo } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors"
import type { MemoInput } from "../types"

/**
 * Builds the SDK memo for a {@link MemoInput}. The one memo builder: every
 * action that takes a memo uses it.
 *
 * A bare string is a text memo, which is what it always meant. The tagged
 * forms exist because the type matters on the wire: an exchange that asks for
 * an id memo will not credit a text memo containing the same digits.
 *
 * @throws {StellarError} `INVALID_MEMO` when the SDK rejects the value, for
 *         example a text memo over 28 bytes or an id that is not a uint64.
 */
export function buildMemo(memo: MemoInput): Memo {
  try {
    if (typeof memo === "string") return Memo.text(memo)

    switch (memo.type) {
      case "text":
        return Memo.text(memo.value)
      case "id":
        // The SDK accepts any integer here and only fails at XDR encoding.
        if (!isUint64(memo.value)) throw new Error(`"${memo.value}" is not a uint64`)
        return Memo.id(memo.value)
      case "hash":
        return Memo.hash(memo.value)
      case "return":
        return Memo.return(memo.value)
      default: {
        // Exhaustive: a new MemoInput variant fails to compile here.
        const unreachable: never = memo
        throw new Error(`Unsupported memo: ${JSON.stringify(unreachable)}`)
      }
    }
  } catch (cause) {
    throw createStellarError(
      "INVALID_MEMO",
      cause instanceof Error ? `Invalid memo: ${cause.message}` : undefined,
      { raw: cause }
    )
  }
}

const isUint64 = (value: string): boolean =>
  /^\d+$/.test(value) && BigInt(value) < BigInt(2) ** BigInt(64)
