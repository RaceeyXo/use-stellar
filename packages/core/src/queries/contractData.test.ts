/**
 * Tests for getContractData — one contract storage entry read straight from
 * the ledger. The SDK mock keeps the real XDR types, so the ledger key the
 * query sends and the entry it decodes are real encodings; only the RPC
 * server is replaced.
 */
import { rpc, xdr, nativeToScVal } from "@stellar/stellar-sdk"
import { StellarError } from "../errors"
import { getContractData } from "./contractData"

// The testnet native-asset (XLM) contract.
const CONTRACT_ID = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"

const networkConfig = {
  network: "testnet",
  sorobanUrl: "https://soroban-testnet.stellar.org",
}

const mockGetLedgerEntries = jest.fn()

function entryFor(value: xdr.ScVal, liveUntilLedgerSeq?: number) {
  return {
    key: {} as xdr.LedgerKey,
    lastModifiedLedgerSeq: 900,
    liveUntilLedgerSeq,
    val: { type: "contractData", contractData: { val: value } },
  }
}

/** The single LedgerKey passed to the last getLedgerEntries call. */
function sentKey(): xdr.LedgerKeyContractData {
  const [key] = mockGetLedgerEntries.mock.calls.at(-1) as [xdr.LedgerKey]
  if (key.type !== "contractData") throw new Error(`expected a contractData key, got ${key.type}`)
  return key.contractData
}

/** The symbol the sent key was built from. */
function sentSymbol(): string {
  const { key } = sentKey()
  if (key.type !== "scvSymbol") throw new Error(`expected a symbol key, got ${key.type}`)
  return key.sym.toString()
}

beforeEach(() => {
  mockGetLedgerEntries.mockReset()
  ;(rpc.Server as unknown as jest.Mock).mockImplementation(() => ({
    getLedgerEntries: mockGetLedgerEntries,
  }))
})

describe("getContractData", () => {
  it("reads a persistent entry by default and returns its value and expiry", async () => {
    mockGetLedgerEntries.mockResolvedValue({
      latestLedger: 1000,
      entries: [entryFor(nativeToScVal(42, { type: "u32" }), 5000)],
    })

    const result = await getContractData<number>(networkConfig, {
      contractId: CONTRACT_ID,
      key: xdr.ScVal.scvSymbol("COUNTER"),
    })

    expect(result).toEqual({ value: 42, liveUntilLedger: 5000, lastModifiedLedger: 900 })
    expect(sentKey().durability.name).toBe("persistent")
    expect(sentSymbol()).toBe("COUNTER")
  })

  it("reads a temporary entry", async () => {
    mockGetLedgerEntries.mockResolvedValue({
      latestLedger: 1000,
      entries: [entryFor(xdr.ScVal.scvBool(true), 1200)],
    })

    const result = await getContractData<boolean>(networkConfig, {
      contractId: CONTRACT_ID,
      key: xdr.ScVal.scvSymbol("NONCE"),
      durability: "temporary",
    })

    expect(result?.value).toBe(true)
    expect(result?.liveUntilLedger).toBe(1200)
    expect(sentKey().durability.name).toBe("temporary")
  })

  it("returns null, not an error, when the entry does not exist", async () => {
    mockGetLedgerEntries.mockResolvedValue({ latestLedger: 1000, entries: [] })

    await expect(
      getContractData(networkConfig, {
        contractId: CONTRACT_ID,
        key: xdr.ScVal.scvSymbol("MISSING"),
      })
    ).resolves.toBeNull()
  })

  it("reports a null expiry when the RPC omits it", async () => {
    mockGetLedgerEntries.mockResolvedValue({
      latestLedger: 1000,
      entries: [entryFor(xdr.ScVal.scvBool(false))],
    })

    const result = await getContractData(networkConfig, {
      contractId: CONTRACT_ID,
      key: xdr.ScVal.scvSymbol("FLAG"),
    })

    expect(result?.liveUntilLedger).toBeNull()
  })

  it("rejects an invalid contract ID with VALIDATION_ERROR before any request", async () => {
    const promise = getContractData(networkConfig, {
      contractId: "not-a-contract",
      key: xdr.ScVal.scvSymbol("COUNTER"),
    })

    await expect(promise).rejects.toBeInstanceOf(StellarError)
    await expect(promise).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(mockGetLedgerEntries).not.toHaveBeenCalled()
  })

  it("rejects a key that is not an xdr.ScVal with VALIDATION_ERROR", async () => {
    await expect(
      getContractData(networkConfig, {
        contractId: CONTRACT_ID,
        key: "COUNTER" as unknown as xdr.ScVal,
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })

  it("accepts a key built with another copy of the SDK", async () => {
    mockGetLedgerEntries.mockResolvedValue({ latestLedger: 1000, entries: [] })
    // A second SDK copy has its own ScVal class: same XDR, fails instanceof.
    const real = xdr.ScVal.scvSymbol("COUNTER")
    const foreign = { toXdr: (format: "base64") => real.toXdr(format) }
    expect(foreign instanceof xdr.ScVal).toBe(false)

    await expect(
      getContractData(networkConfig, {
        contractId: CONTRACT_ID,
        key: foreign as unknown as xdr.ScVal,
      })
    ).resolves.toBeNull()
    expect(sentSymbol()).toBe("COUNTER")
  })

  it("rejects an unknown durability with VALIDATION_ERROR", async () => {
    await expect(
      getContractData(networkConfig, {
        contractId: CONTRACT_ID,
        key: xdr.ScVal.scvSymbol("COUNTER"),
        durability: "instance" as never,
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })

  it("rejects with VALIDATION_ERROR when no RPC URL is configured", async () => {
    await expect(
      getContractData(
        { network: "mainnet", sorobanUrl: undefined as unknown as string },
        { contractId: CONTRACT_ID, key: xdr.ScVal.scvSymbol("COUNTER") }
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })

  it("lets a failed request surface as an error instead of a missing entry", async () => {
    mockGetLedgerEntries.mockRejectedValue(new Error("socket hang up"))

    await expect(
      getContractData(networkConfig, {
        contractId: CONTRACT_ID,
        key: xdr.ScVal.scvSymbol("COUNTER"),
      })
    ).rejects.toThrow("socket hang up")
  })
})
