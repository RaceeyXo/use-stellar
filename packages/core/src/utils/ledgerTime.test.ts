import { xdr } from "@stellar/stellar-sdk"
import { DEFAULT_APPROVAL_LEDGERS } from "../actions/tokenTransfer"
import { ESTIMATED_LEDGER_CLOSE_MS, estimateLedgers, ledgerCloseTimeMs } from "./ledgerTime"

const CLOSE_SECONDS = 1_798_000_000n
const CLOSE_MS = 1_798_000_000_750n

function signature(): xdr.LedgerCloseValueSignature {
  return new xdr.LedgerCloseValueSignature({
    nodeId: xdr.PublicKey.publicKeyTypeEd25519(new Uint8Array(32)),
    signature: new Uint8Array(64),
  })
}

function stellarValue(ext: xdr.StellarValueExt): xdr.StellarValue {
  return new xdr.StellarValue({
    txSetHash: new Uint8Array(32),
    closeTime: CLOSE_SECONDS,
    upgrades: [],
    ext,
  })
}

describe("ledger time (CAP-88, #742)", () => {
  it("decodes a StellarValue carrying the millisecond close time arm", () => {
    const value = stellarValue(
      xdr.StellarValueExt.stellarValueSignedMs(
        new xdr.StellarValueSignedMsValue({ closeTimeMs: CLOSE_MS, lcValueSignature: signature() })
      )
    )
    const decoded = xdr.StellarValue.fromXdr(value.toXdr("base64"), "base64")
    expect(decoded.ext.type).toBe("stellarValueSignedMs")
    expect(ledgerCloseTimeMs(decoded)).toBe(CLOSE_MS)
    // The whole-second close time keeps its meaning.
    expect(BigInt(decoded.closeTime)).toBe(CLOSE_SECONDS)
  })

  it("falls back to whole seconds for a ledger from before Protocol 30", () => {
    const value = stellarValue(xdr.StellarValueExt.stellarValueSigned(signature()))
    expect(ledgerCloseTimeMs(value)).toBe(CLOSE_SECONDS * 1000n)
  })

  it("estimates ledgers from the observed close time when given one", () => {
    expect(ESTIMATED_LEDGER_CLOSE_MS).toBe(5_000)
    expect(estimateLedgers(60_000)).toBe(12)
    // Ledgers 500 ms apart: ten times as many for the same time.
    expect(estimateLedgers(60_000, { ledgerCloseMs: 500 })).toBe(120)
    // Never shorter than asked.
    expect(estimateLedgers(1, { ledgerCloseMs: 500 })).toBe(1)
    expect(DEFAULT_APPROVAL_LEDGERS).toBe(17_280)
  })

  it("rejects a negative duration or a non-positive close time", () => {
    for (const call of [
      () => estimateLedgers(-1),
      () => estimateLedgers(1000, { ledgerCloseMs: 0 }),
      () => estimateLedgers(1000, { ledgerCloseMs: Number.NaN }),
    ]) {
      expect(call).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }))
    }
  })
})
