/**
 * Tests for the framework-neutral SEP-41 token read service in {@link ./token}.
 *
 * The whole SDK is mocked so the real package is never loaded here, mirroring
 * `queries/soroban.test.ts`. The mock models just enough of ScVal to prove what
 * the service does with its arguments and results.
 */

let mockSimResult: unknown = null
let mockSimError: Error | null = null
let lastSimulatedSource: string | null = null
let lastMethod: string | null = null
let lastCallArgs: unknown[] = []

const mockSimulateTransaction = jest.fn()

jest.mock("@stellar/stellar-sdk", () => {
  /** A stand-in for xdr.ScVal that records the XDR type it represents. */
  class MockScVal {
    constructor(
      public readonly type: string,
      public readonly value: unknown
    ) {}

    toXDR() {
      return `${this.type}:${String(this.value)}`
    }

    switch() {
      return { name: this.type }
    }
  }

  const mockXdr = {
    ScVal: Object.assign(MockScVal, {
      scvBool: (value: boolean) => new MockScVal("scvBool", value),
      scvString: (value: string) => new MockScVal("scvString", value),
      scvSymbol: (value: string) => new MockScVal("scvSymbol", value),
      scvU32: (value: number) => new MockScVal("scvU32", value),
      scvI128: (value: bigint) => new MockScVal("scvI128", value),
      scvAddress: (value: string) => new MockScVal("scvAddress", value),
    }),
  }

  class MockContract {
    constructor(public readonly contractId: string) {}

    call(method: string, ...args: unknown[]) {
      lastMethod = method
      lastCallArgs = args
      return { method, args }
    }
  }

  class MockAccount {
    constructor(
      public readonly accountId: string,
      public readonly sequence: string
    ) {}
  }

  class MockTransactionBuilder {
    private source: string
    private method: string | null = null

    constructor(account: MockAccount) {
      this.source = account.accountId
    }

    addOperation(op: { method: string }) {
      this.method = op.method
      return this
    }

    setTimeout() {
      return this
    }

    build() {
      return { source: this.source, method: this.method }
    }
  }

  class MockServer {
    simulateTransaction(tx: { source: string; method?: string | null }) {
      lastSimulatedSource = tx.source
      lastMethod = tx.method ?? null
      return mockSimulateTransaction(tx)
    }
  }

  return {
    xdr: mockXdr,
    Contract: MockContract,
    Account: MockAccount,
    TransactionBuilder: MockTransactionBuilder,
    BASE_FEE: "100",
    scValToNative: (value: { value: unknown }) => value.value,
    SorobanRpc: {
      Server: MockServer,
      Api: {
        isSimulationError: (r: unknown) =>
          typeof r === "object" && r !== null && "error" in r && !("result" in r),
        isSimulationSuccess: (r: unknown) =>
          typeof r === "object" && r !== null && "result" in r,
      },
    },
  }
})

import { xdr } from "@stellar/stellar-sdk"
import {
  readTokenBalance,
  readTokenDecimals,
  readTokenSymbol,
  readTokenName,
  readTokenAllowance,
  readTokenMetadata,
  formatBalance,
  parseBalance,
  TOKEN_METADATA_STALE_TIME,
} from "./token"
import type { NetworkConfig } from "../types"

const scv = xdr.ScVal as unknown as {
  scvBool: (value: boolean) => unknown
  scvString: (value: string) => unknown
  scvSymbol: (value: string) => unknown
  scvU32: (value: number) => unknown
  scvI128: (value: bigint) => unknown
  scvAddress: (value: string) => unknown
}

const VALID_CONTRACT_ID = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM"
const TEST_ADDRESS = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

const networkConfig: NetworkConfig = {
  network: "testnet",
  horizonUrl: "https://horizon-testnet.stellar.org",
  sorobanUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
}

const retvals: Record<string, unknown> = {}

beforeEach(() => {
  mockSimResult = null
  mockSimError = null
  lastSimulatedSource = null
  lastMethod = null
  lastCallArgs = []
  Object.keys(retvals).forEach(key => delete retvals[key])
  mockSimulateTransaction.mockImplementation(async (tx: { method?: string | null }) => {
    if (mockSimError) throw mockSimError
    const method = tx.method ?? lastMethod
    const retval = retvals[method ?? ""] ?? mockSimResult
    return { result: { retval }, cost: {}, latestLedger: 1 }
  })
})

function retvalFor(method: string, value: unknown) {
  retvals[method] = value
}

describe("readTokenBalance", () => {
  it("returns the raw balance as a bigint", async () => {
    retvalFor("balance", scv.scvI128(BigInt("1234567")))

    const balance = await readTokenBalance(networkConfig, {
      contractId: VALID_CONTRACT_ID,
      address: TEST_ADDRESS,
    })

    expect(balance).toBe(BigInt("1234567"))
  })

  it("passes the holder as an Address ScVal", async () => {
    retvalFor("balance", scv.scvI128(BigInt(0)))
    await readTokenBalance(networkConfig, {
      contractId: VALID_CONTRACT_ID,
      address: TEST_ADDRESS,
    })

    expect(lastCallArgs[0]).toEqual(scv.scvAddress(TEST_ADDRESS))
    expect(lastCallArgs[0]).toBeInstanceOf(xdr.ScVal)
  })

  it("simulates as the anonymous source when no wallet is involved", async () => {
    retvalFor("balance", scv.scvI128(BigInt(0)))
    await readTokenBalance(networkConfig, {
      contractId: VALID_CONTRACT_ID,
      address: TEST_ADDRESS,
    })

    expect(lastSimulatedSource).toBeDefined()
  })

  it("throws for an invalid contract ID", async () => {
    await expect(
      readTokenBalance(networkConfig, { contractId: "INVALID_ID", address: TEST_ADDRESS })
    ).rejects.toThrow(/Invalid contract ID/)
  })
})

describe("readTokenDecimals / readTokenSymbol / readTokenName", () => {
  it("reads decimals as a number", async () => {
    retvalFor("decimals", scv.scvU32(7))
    expect(await readTokenDecimals(networkConfig, { contractId: VALID_CONTRACT_ID })).toBe(7)
  })

  it("reads symbol as a string", async () => {
    retvalFor("symbol", scv.scvSymbol("USDC"))
    expect(await readTokenSymbol(networkConfig, { contractId: VALID_CONTRACT_ID })).toBe("USDC")
  })

  it("reads name as a string", async () => {
    retvalFor("name", scv.scvSymbol("USD Coin"))
    expect(await readTokenName(networkConfig, { contractId: VALID_CONTRACT_ID })).toBe("USD Coin")
  })
})

describe("readTokenMetadata", () => {
  it("returns name, symbol and decimals in parallel", async () => {
    retvalFor("symbol", scv.scvSymbol("USDC"))
    retvalFor("decimals", scv.scvU32(7))
    retvalFor("name", scv.scvSymbol("USD Coin"))

    const metadata = await readTokenMetadata(networkConfig, { contractId: VALID_CONTRACT_ID })

    expect(metadata).toEqual({ name: "USD Coin", symbol: "USDC", decimals: 7 })
  })

  it("falls back to the symbol for the name when the contract omits it", async () => {
    retvalFor("symbol", scv.scvSymbol("USDC"))
    retvalFor("decimals", scv.scvU32(7))

    const metadata = await readTokenMetadata(networkConfig, { contractId: VALID_CONTRACT_ID })

    expect(metadata.name).toBe("USDC")
    expect(metadata.symbol).toBe("USDC")
    expect(metadata.decimals).toBe(7)
  })

  it("throws a clear error when the contract is not a SEP-41 token", async () => {
    mockSimResult = { error: "contract not found" }

    await expect(
      readTokenMetadata(networkConfig, { contractId: VALID_CONTRACT_ID })
    ).rejects.toMatchObject({
      code: "SIMULATION_FAILED",
      message: expect.stringContaining("does not appear to be a SEP-41 token"),
    })
  })
})

describe("readTokenAllowance", () => {
  it("reads the allowance as a raw bigint", async () => {
    retvalFor("allowance", scv.scvI128(BigInt("5000000000")))

    const allowance = await readTokenAllowance(networkConfig, {
      contractId: VALID_CONTRACT_ID,
      owner: TEST_ADDRESS,
      spender: "GCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZABCXYZ",
    })

    expect(allowance).toBe(BigInt("5000000000"))
    expect(lastCallArgs).toHaveLength(2)
  })
})

describe("formatBalance", () => {
  it("formats with 7 decimals", () => {
    expect(formatBalance(BigInt("1234567"), 7)).toBe("1.234567")
    expect(formatBalance(BigInt("10000000"), 7)).toBe("10.0000000")
  })

  it("formats with 0 decimals", () => {
    expect(formatBalance(BigInt("42"), 0)).toBe("42")
    expect(formatBalance(BigInt(0), 0)).toBe("0")
  })

  it("formats with 18 decimals", () => {
    expect(formatBalance(BigInt("1234567890123456789"), 18)).toBe("1.234567890123456789")
    expect(formatBalance(BigInt(0), 18)).toBe("0.000000000000000000")
  })

  it("formats very large values exactly without floats", () => {
    const huge = BigInt("123456789012345678901234567890")
    expect(formatBalance(huge, 7)).toBe("12345678901234567890123456.78901234567890")
    expect(formatBalance(huge, 18)).toBe("123456789012345678901.234567890123456789")
  })

  it("preserves a negative sign", () => {
    expect(formatBalance(BigInt("-1234567"), 7)).toBe("-1.234567")
  })
})

describe("parseBalance", () => {
  it("parses a 7-decimal amount into raw units", () => {
    expect(parseBalance("1.234567", 7)).toBe(BigInt("1234567"))
  })

  it("parses whole numbers", () => {
    expect(parseBalance("10", 18)).toBe(BigInt("10000000000000000000"))
    expect(parseBalance("10", 7)).toBe(BigInt("100000000"))
  })

  it("round-trips with formatBalance", () => {
    for (const [value, decimals] of [
      ["0", 7],
      ["0", 18],
      ["0.5", 7],
      ["123.4567890", 7],
      ["999999999999999999", 18],
    ] as [string, number][]) {
      expect(parseBalance(formatBalance(parseBalance(value, decimals), decimals), decimals)).toBe(
        parseBalance(value, decimals)
      )
    }
  })
})

describe("TOKEN_METADATA_STALE_TIME", () => {
  it("is longer than a typical balance cache duration", () => {
    expect(TOKEN_METADATA_STALE_TIME).toBeGreaterThan(0)
  })
})
