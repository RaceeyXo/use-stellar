import { Address, Asset, Networks, scValToNative, type xdr } from "@stellar/stellar-sdk"
import { getHorizonServer } from "../utils"
import { toMuxedContractAddress } from "../utils/muxedContract"
import { sendPayment, type SendPaymentRuntime } from "./sendPayment"
import { invokeContract } from "./sorobanWrite"

jest.mock("./sorobanWrite", () => ({
  ...jest.requireActual("./sorobanWrite"),
  invokeContract: jest.fn(),
}))
jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  canSignTransactions: () => true,
  getHorizonServer: jest.fn(),
}))

const mockInvoke = invokeContract as jest.Mock
const SENDER = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
const EXCHANGE = "CA3D5KRYM6CB7OWQ6TWYRR3Z4T7GNZLKERYNZGGA5SOAOPIFY6YQGAXE"
const CUSTOMER = toMuxedContractAddress(EXCHANGE, "4242")

function runtime(): SendPaymentRuntime {
  return {
    network: "testnet",
    networkConfig: {
      network: "testnet",
      networkPassphrase: Networks.TESTNET,
      horizonUrl: "https://horizon-testnet.stellar.org",
      sorobanUrl: "https://soroban-testnet.stellar.org",
    },
    wallet: {
      connected: true,
      connecting: false,
      address: SENDER,
      network: "testnet",
      wallet: "freighter",
      walletName: "Freighter",
      error: null,
      walletNetwork: "testnet",
      walletNetworkPassphrase: Networks.TESTNET,
    },
    queryStore: { invalidate: jest.fn() },
  } as unknown as SendPaymentRuntime
}

beforeEach(() => {
  mockInvoke.mockReset().mockResolvedValue({ hash: "soroban-hash", result: null })
})

describe("sendPayment to a muxed contract (W...) address (#740)", () => {
  it("sends the asset's Stellar Asset Contract transfer to the W... address", async () => {
    const result = await sendPayment(runtime(), {
      to: CUSTOMER,
      asset: { code: "USDC", issuer: ISSUER },
      amount: "12.5",
    })

    expect(result).toEqual({ hash: "soroban-hash", status: "success" })
    const [, options] = mockInvoke.mock.calls[0]
    expect(options.contractId).toBe(new Asset("USDC", ISSUER).contractId(Networks.TESTNET))
    expect(options.method).toBe("transfer")
    const [from, to, amount] = options.args as xdr.ScVal[]
    expect(Address.fromScVal(from).toString()).toBe(SENDER)
    expect(Address.fromScVal(to).toString()).toBe(CUSTOMER)
    expect(scValToNative(amount)).toBe(125_000_000n)
    // No classic payment is built for a W... destination.
    expect(getHorizonServer).not.toHaveBeenCalled()
  })

  it("uses the native asset's contract for XLM", async () => {
    await sendPayment(runtime(), { to: CUSTOMER, asset: "XLM", amount: "1" })
    expect(mockInvoke.mock.calls[0][1].contractId).toBe(Asset.native().contractId(Networks.TESTNET))
  })

  it("refuses a memo, which a Soroban transaction cannot carry", async () => {
    await expect(
      sendPayment(runtime(), { to: CUSTOMER, asset: "XLM", amount: "1", memo: "invoice-1" })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", message: expect.stringContaining("memo") })
    expect(mockInvoke).not.toHaveBeenCalled()
  })

  it("refuses an amount with more than seven decimal places or of zero", async () => {
    for (const amount of ["0.00000001", "0"]) {
      await expect(
        sendPayment(runtime(), { to: CUSTOMER, asset: "XLM", amount })
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    }
    expect(mockInvoke).not.toHaveBeenCalled()
  })
})
