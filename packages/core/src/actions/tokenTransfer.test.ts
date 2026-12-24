import { Address, scValToNative, xdr } from "@stellar/stellar-sdk"
import { tokenBalanceKey } from "../cache/keys"
import { createSorobanServer } from "../queries/soroban"
import { invokeContract } from "./sorobanWrite"
import { approveToken, DEFAULT_APPROVAL_LEDGERS, transferToken } from "./tokenTransfer"
import type { SorobanWriteRuntime } from "./sorobanWrite"
import { toMuxedContractAddress } from "../utils/muxedContract"

jest.mock("./sorobanWrite", () => ({
  ...jest.requireActual("./sorobanWrite"),
  invokeContract: jest.fn(),
}))
jest.mock("../queries/soroban", () => ({
  ...jest.requireActual("../queries/soroban"),
  createSorobanServer: jest.fn(),
}))

const mockInvoke = invokeContract as jest.Mock
const mockCreateServer = createSorobanServer as jest.Mock

const CONTRACT_ID = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
const FROM = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const TO = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
const SOROBAN_URL = "https://soroban-testnet.stellar.org"
const RECIPIENT_CONTRACT = "CA3D5KRYM6CB7OWQ6TWYRR3Z4T7GNZLKERYNZGGA5SOAOPIFY6YQGAXE"

function runtime(overrides: Partial<SorobanWriteRuntime> = {}) {
  const queryStore = { invalidate: jest.fn() }
  return {
    queryStore,
    runtime: {
      network: "testnet",
      networkConfig: {
        network: "testnet",
        networkPassphrase: "Test SDF Network ; September 2015",
        horizonUrl: "https://horizon-testnet.stellar.org",
        sorobanUrl: SOROBAN_URL,
      },
      wallet: { connected: true, address: FROM, wallet: "freighter" },
      queryStore,
      ...overrides,
    } as unknown as SorobanWriteRuntime,
  }
}

function decodeArgs(args: xdr.ScVal[]) {
  return args.map(arg =>
    arg.type === "scvAddress" ? Address.fromScVal(arg).toString() : scValToNative(arg)
  )
}

beforeEach(() => {
  mockInvoke.mockReset().mockResolvedValue({ hash: "abc123", result: null })
  mockCreateServer.mockReset()
})

describe("transferToken", () => {
  it("sends to a W... muxed contract as a muxed-contract ScAddress (#740)", async () => {
    const W = toMuxedContractAddress(RECIPIENT_CONTRACT, "4242")
    const { runtime: rt, queryStore } = runtime()
    await transferToken(rt, { contractId: CONTRACT_ID, to: W, amount: 5n })
    const [, options] = mockInvoke.mock.calls[0]
    const to = options.args[1] as xdr.ScVal
    if (to.type !== "scvAddress") throw new Error(to.type)
    expect(to.address.type).toBe("scAddressTypeMuxedContract")
    expect(Address.fromScVal(to).toString()).toBe(W)
    // The balance lives on the underlying contract, so that is what refreshes.
    expect(queryStore.invalidate).toHaveBeenCalledWith(
      tokenBalanceKey(SOROBAN_URL, "testnet", CONTRACT_ID, RECIPIENT_CONTRACT)
    )
    expect(queryStore.invalidate).not.toHaveBeenCalledWith(
      tokenBalanceKey(SOROBAN_URL, "testnet", CONTRACT_ID, W)
    )
  })

  it("refuses a W... address anywhere but the recipient", async () => {
    const W = toMuxedContractAddress(RECIPIENT_CONTRACT, "1")
    const { runtime: rt } = runtime()
    await expect(
      approveToken(rt, { contractId: CONTRACT_ID, spender: W, amount: 1n, expirationLedger: 10 })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(mockInvoke).not.toHaveBeenCalled()
  })

  it("calls transfer(from, to, amount) through invokeContract", async () => {
    const { runtime: rt } = runtime()
    await expect(
      transferToken(rt, { contractId: CONTRACT_ID, to: TO, amount: 15n })
    ).resolves.toEqual({
      hash: "abc123",
    })
    const [passedRuntime, options] = mockInvoke.mock.calls[0]
    expect(passedRuntime).toBe(rt)
    expect(options.contractId).toBe(CONTRACT_ID)
    expect(options.method).toBe("transfer")
    expect(options.args[2].type).toBe("scvI128")
    expect(decodeArgs(options.args)).toEqual([FROM, TO, 15n])
  })

  it("refreshes the balances of the sender and the recipient", async () => {
    const { runtime: rt, queryStore } = runtime()
    await transferToken(rt, { contractId: CONTRACT_ID, to: TO, amount: 1n })
    expect(queryStore.invalidate).toHaveBeenCalledWith(
      tokenBalanceKey(SOROBAN_URL, "testnet", CONTRACT_ID, FROM)
    )
    expect(queryStore.invalidate).toHaveBeenCalledWith(
      tokenBalanceKey(SOROBAN_URL, "testnet", CONTRACT_ID, TO)
    )
  })

  it("does not refresh anything when the transfer fails", async () => {
    const { runtime: rt, queryStore } = runtime()
    mockInvoke.mockRejectedValue(new Error("rejected"))
    await expect(
      transferToken(rt, { contractId: CONTRACT_ID, to: TO, amount: 1n })
    ).rejects.toThrow("rejected")
    expect(queryStore.invalidate).not.toHaveBeenCalled()
  })

  it.each([0n, -1n])("rejects an amount of %p", async amount => {
    const { runtime: rt } = runtime()
    await expect(
      transferToken(rt, { contractId: CONTRACT_ID, to: TO, amount })
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
    expect(mockInvoke).not.toHaveBeenCalled()
  })

  it("rejects a bad recipient before signing", async () => {
    const { runtime: rt } = runtime()
    await expect(
      transferToken(rt, { contractId: CONTRACT_ID, to: "nobody", amount: 1n })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(mockInvoke).not.toHaveBeenCalled()
  })

  it("needs a connected wallet", async () => {
    const { runtime: rt } = runtime({
      wallet: { connected: false, address: null } as SorobanWriteRuntime["wallet"],
    })
    await expect(
      transferToken(rt, { contractId: CONTRACT_ID, to: TO, amount: 1n })
    ).rejects.toMatchObject({
      code: "WALLET_NOT_CONNECTED",
    })
  })
})

describe("approveToken", () => {
  it("defaults the expiry to the latest ledger plus about a day", async () => {
    mockCreateServer.mockReturnValue({
      getLatestLedger: jest.fn().mockResolvedValue({ sequence: 1000 }),
    })
    const { runtime: rt } = runtime()
    await approveToken(rt, { contractId: CONTRACT_ID, spender: TO, amount: 500n })
    const [, options] = mockInvoke.mock.calls[0]
    expect(options.method).toBe("approve")
    expect(options.args[3].type).toBe("scvU32")
    expect(decodeArgs(options.args)).toEqual([FROM, TO, 500n, 1000 + DEFAULT_APPROVAL_LEDGERS])
  })

  it("uses the given expiry without asking the network", async () => {
    const { runtime: rt } = runtime()
    await approveToken(rt, {
      contractId: CONTRACT_ID,
      spender: TO,
      amount: 0n,
      expirationLedger: 42,
    })
    expect(mockCreateServer).not.toHaveBeenCalled()
    expect(decodeArgs(mockInvoke.mock.calls[0][1].args)).toEqual([FROM, TO, 0n, 42])
  })

  it.each([-1, 1.5, 2 ** 32])("rejects an expiry ledger of %p", async expirationLedger => {
    const { runtime: rt } = runtime()
    await expect(
      approveToken(rt, { contractId: CONTRACT_ID, spender: TO, amount: 1n, expirationLedger })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(mockInvoke).not.toHaveBeenCalled()
  })

  it("rejects a negative allowance", async () => {
    const { runtime: rt } = runtime()
    await expect(
      approveToken(rt, { contractId: CONTRACT_ID, spender: TO, amount: -1n, expirationLedger: 5 })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })
})
