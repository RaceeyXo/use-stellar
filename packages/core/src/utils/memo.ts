import { Memo } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors"
import type { MemoInput } from "../types"

/** Build a Stellar memo while preserving its on-wire type. */
export function buildMemo(memo: MemoInput): Memo {
  try {
    if (typeof memo === "string") return Memo.text(memo)

    switch (memo.type) {
      case "text":
        return Memo.text(memo.value)
      case "id":
        return Memo.id(memo.value)
      case "hash":
        return Memo.hash(memo.value)
      case "return":
        return Memo.return(memo.value)
    }
  } catch (cause) {
    throw createStellarError("INVALID_MEMO", undefined, { raw: cause })
  }
}
