import { Address, scValToNative, xdr } from "@stellar/stellar-sdk"
import { createStellarError } from "../errors"
import {
  formatTokenAmount,
  parseTokenAmount,
  readTokenAllowance,
  readTokenBalance,
  readTokenMetadata,
  tokenAddressScVal,
  tokenAmountScVal,
} from "./token"
import { simulateContractCall } from "./soroban"

jest.mock("./soroban", () => ({
  ...jest.requireActual("./soroban"),
  simulateContractCall: jest.fn(),
}))

const mockSimulate = simulateContractCall as jest.Mock

// The testnet native-asset (XLM) contract.
const CONTRACT_ID = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
const ACCOUNT = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const SPENDER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
const NETWORK = {
  sorobanUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
}

/** Answers each SEP-41 read with the value given for its method. */
function answer(values: Record<string, unknown>) {
  mockSimulate.mockImplementation(async (_net, { method }: { method: string }) => {
    const value = values[method]
    if (value instanceof Error) throw value
    return value
  })
}

beforeEach(() => mockSimulate.mockReset())

describe("formatTokenAmount", () => {
  it.each([
    [0n, 0, "0"],
    [0n, 7, "0.0000000"],
    [0n, 18, "0.000000000000000000"],
    [5n, 0, "5"],
    [12345678n, 7, "1.2345678"],
    [1n, 7, "0.0000001"],
    [10n ** 18n, 18, "1.000000000000000000"],
    [-15000000n, 7, "-1.5000000"],
  ])("formats %p with %p decimals as %p", (raw, decimals, expected) => {
    expect(formatTokenAmount(raw, decimals)).toBe(expected)
  })

  it("keeps the largest i128 exact", () => {
    const max = 2n ** 127n - 1n
    expect(formatTokenAmount(max, 18)).toBe("170141183460469231731.687303715884105727")
    expect(formatTokenAmount(max, 7)).toBe("17014118346046923173168730371588.4105727")
  })

  it("rejects decimals that are not a whole number in range", () => {
    expect(() => formatTokenAmount(1n, -1)).toThrow(/whole number/)
    expect(() => formatTokenAmount(1n, 1.5)).toThrow(/whole number/)
    expect(() => formatTokenAmount(1n, 256)).toThrow(/whole number/)
  })
})

describe("parseTokenAmount", () => {
  it.each([
    ["1.5", 7, 15000000n],
    ["10", 18, 10n ** 19n],
    ["0", 0, 0n],
    ["42", 0, 42n],
    [".5", 1, 5n],
    ["3.", 2, 300n],
    ["-2.25", 2, -225n],
    [" 1.0000001 ", 7, 10000001n],
  ])("parses %p with %p decimals as %p", (amount, decimals, expected) => {
    expect(parseTokenAmount(amount, decimals)).toBe(expected)
  })

  it("is the inverse of formatTokenAmount for very large values", () => {
    const raw = 2n ** 127n - 1n
    expect(parseTokenAmount(formatTokenAmount(raw, 18), 18)).toBe(raw)
  })

  it("rejects more decimal places than the token has, instead of rounding", () => {
    expect(() => parseTokenAmount("1.12345678", 7)).toThrow(
      /8 decimal places, but this token has 7/
    )
    expect(() => parseTokenAmount("1.5", 0)).toThrow(/decimal places/)
  })

  it.each(["", ".", "abc", "1e5", "1,5", "--1", "0x10", "1.2.3"])(
    "rejects %p with a VALIDATION_ERROR",
    amount => {
      expect(() => parseTokenAmount(amount, 7)).toThrow(
        expect.objectContaining({ code: "VALIDATION_ERROR" })
      )
    }
  )
})

describe("SEP-41 arguments", () => {
  it("encodes an amount as an i128", () => {
    const value = tokenAmountScVal(-(2n ** 127n))
    expect(value.switch()).toBe(xdr.ScValType.scvI128())
    expect(scValToNative(value)).toBe(-(2n ** 127n))
  })

  it("rejects an amount outside the i128 range", () => {
    expect(() => tokenAmountScVal(2n ** 127n)).toThrow(/does not fit in an i128/)
  })

  it("encodes accounts and contracts as addresses, and rejects anything else", () => {
    expect(Address.fromScVal(tokenAddressScVal(ACCOUNT)).toString()).toBe(ACCOUNT)
    expect(Address.fromScVal(tokenAddressScVal(CONTRACT_ID)).toString()).toBe(CONTRACT_ID)
    expect(() => tokenAddressScVal("not-an-address")).toThrow(
      expect.objectContaining({ code: "VALIDATION_ERROR" })
    )
  })
})

describe("readTokenMetadata", () => {
  it("reads name, symbol and decimals", async () => {
    answer({ name: "USD Coin", symbol: "USDC", decimals: 7 })
    await expect(readTokenMetadata(NETWORK, { contractId: CONTRACT_ID })).resolves.toEqual({
      name: "USD Coin",
      symbol: "USDC",
      decimals: 7,
    })
    expect(mockSimulate).toHaveBeenCalledWith(NETWORK, {
      contractId: CONTRACT_ID,
      method: "decimals",
      args: [],
    })
  })

  it("says clearly when the contract is not a token", async () => {
    answer({
      name: createStellarError(
        "SIMULATION_FAILED",
        "RPC simulation error: HostError: missing function"
      ),
      symbol: "X",
      decimals: 7,
    })
    await expect(readTokenMetadata(NETWORK, { contractId: CONTRACT_ID })).rejects.toMatchObject({
      code: "SIMULATION_FAILED",
      message: expect.stringContaining(
        `Contract "${CONTRACT_ID}" does not look like a SEP-41 token`
      ),
    })
  })

  it("treats a wrong return type as not a token", async () => {
    answer({ name: "Thing", symbol: "THG", decimals: "seven" })
    await expect(readTokenMetadata(NETWORK, { contractId: CONTRACT_ID })).rejects.toMatchObject({
      code: "SIMULATION_FAILED",
      message: expect.stringContaining("decimals() did not return a whole number"),
    })
  })

  it("passes a network error through instead of calling the contract not a token", async () => {
    const outage = createStellarError("NETWORK_ERROR", "connect ECONNREFUSED")
    answer({ name: outage, symbol: "X", decimals: 7 })
    await expect(readTokenMetadata(NETWORK, { contractId: CONTRACT_ID })).rejects.toBe(outage)
  })

  it("rejects an invalid contract ID before any request", async () => {
    await expect(readTokenMetadata(NETWORK, { contractId: "GABC" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
    expect(mockSimulate).not.toHaveBeenCalled()
  })
})

describe("balance and allowance", () => {
  it("reads a balance as a bigint, passing the address as an Address argument", async () => {
    answer({ balance: 2n ** 100n })
    await expect(
      readTokenBalance(NETWORK, { contractId: CONTRACT_ID, address: ACCOUNT })
    ).resolves.toBe(2n ** 100n)
    const [, { args }] = mockSimulate.mock.calls[0]
    expect(Address.fromScVal(args[0]).toString()).toBe(ACCOUNT)
  })

  it("treats a balance that is not an i128 as not a token", async () => {
    answer({ balance: 5 })
    await expect(
      readTokenBalance(NETWORK, { contractId: CONTRACT_ID, address: ACCOUNT })
    ).rejects.toThrow(/balance\(\) did not return an i128/)
  })

  it("reads an allowance with owner then spender", async () => {
    answer({ allowance: 50n })
    await expect(
      readTokenAllowance(NETWORK, { contractId: CONTRACT_ID, owner: ACCOUNT, spender: SPENDER })
    ).resolves.toBe(50n)
    const [, { method, args }] = mockSimulate.mock.calls[0]
    expect(method).toBe("allowance")
    expect(args.map((a: xdr.ScVal) => Address.fromScVal(a).toString())).toEqual([ACCOUNT, SPENDER])
  })
})
