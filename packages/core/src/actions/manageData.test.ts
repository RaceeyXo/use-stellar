import { Networks, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk"
import { mockAccountData, TESTNET_ADDRESS_A } from "../__mocks__/@stellar/stellar-sdk"
import { canSignTransactions, getHorizonServer } from "../utils"
import { getWalletAdapter } from "../wallets"
import { WalletAdapterError } from "../wallets/types"
import { onlineManager } from "../runtime/onlineManager"
import { accountKey } from "../cache/keys"
import { fetchAccount } from "../queries/account"
import { manageData, type ManageDataRuntime } from "./manageData"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
  canSignTransactions: jest.fn(),
}))
jest.mock("../wallets")

const HORIZON = "https://horizon-testnet.stellar.org"
const signTransaction = jest.fn()
const submitTransaction = jest.fn()
const loadAccount = jest.fn()

function runtime(wallet: Partial<ManageDataRuntime["wallet"]> = {}) {
  return {
    network: "testnet" as const,
    networkConfig: {
      network: "testnet" as const,
      horizonUrl: HORIZON,
      networkPassphrase: Networks.TESTNET,
    },
    wallet: {
      connected: true,
      connecting: false,
      address: TESTNET_ADDRESS_A,
      network: "testnet" as const,
      wallet: "freighter",
      walletName: "Freighter",
      error: null,
      walletNetwork: "testnet" as const,
      walletNetworkPassphrase: Networks.TESTNET,
      ...wallet,
    },
    queryStore: { invalidate: jest.fn() },
  }
}

/** The manageData operation inside the XDR the wallet was asked to sign. */
function signedOperation() {
  const tx = TransactionBuilder.fromXdr(signTransaction.mock.calls[0][0], Networks.TESTNET)
  return (tx as unknown as { operations: { type: string; name: string; value?: Buffer }[] })
    .operations[0]
}

describe("actions/manageData", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    onlineManager.setOnline(true)
    ;(canSignTransactions as jest.Mock).mockReturnValue(true)
    loadAccount.mockResolvedValue({ ...mockAccountData, sequence: "100" })
    submitTransaction.mockResolvedValue({ hash: "tx-hash", successful: true, ledger: 7 })
    ;(getHorizonServer as jest.Mock).mockReturnValue({
      loadAccount,
      submitTransaction,
      fetchBaseFee: jest.fn().mockResolvedValue(100),
    })
    signTransaction.mockImplementation(async (unsigned: string) => unsigned)
    ;(getWalletAdapter as jest.Mock).mockReturnValue({ signTransaction })
  })

  it("sets an entry, submits it and invalidates the account cache", async () => {
    const rt = runtime()
    await expect(
      manageData(rt, { name: "profile", value: "https://example.com" })
    ).resolves.toEqual({ hash: "tx-hash", status: "success", ledger: 7 })
    const op = signedOperation()
    expect(op.type).toBe("manageData")
    expect(op.name).toBe("profile")
    expect(Buffer.from(op.value ?? []).toString("utf8")).toBe("https://example.com")
    expect(rt.queryStore.invalidate).toHaveBeenCalledWith(
      accountKey(HORIZON, "testnet", TESTNET_ADDRESS_A)
    )
  })

  it("updates an existing entry with the same operation", async () => {
    await manageData(runtime(), { name: "profile", value: "v2" })
    expect(Buffer.from(signedOperation().value ?? []).toString("utf8")).toBe("v2")
  })

  it("removes an entry when value is null", async () => {
    await manageData(runtime(), { name: "profile", value: null })
    const op = signedOperation()
    expect(op.name).toBe("profile")
    expect(op.value).toBeUndefined()
  })

  it("accepts exactly 64 bytes", async () => {
    await expect(
      manageData(runtime(), { name: "n".repeat(64), value: "v".repeat(64) })
    ).resolves.toMatchObject({ status: "success" })
  })

  it.each([
    ["a value over 64 bytes", { name: "k", value: "v".repeat(65) }],
    ["a name over 64 bytes", { name: "n".repeat(65), value: "v" }],
    // 22 three-byte characters: 22 characters, 66 bytes.
    ["multi-byte text over 64 bytes", { name: "k", value: "€".repeat(22) }],
    ["a multi-byte name over 64 bytes", { name: "ü".repeat(33), value: "v" }],
    ["an empty name", { name: "", value: "v" }],
    ["an empty value", { name: "k", value: "" }],
  ])("refuses %s with VALIDATION_ERROR before signing", async (_label, options) => {
    await expect(manageData(runtime(), options)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
    expect(signTransaction).not.toHaveBeenCalled()
  })

  it("refuses a wallet on the wrong network", async () => {
    await expect(
      manageData(runtime({ walletNetwork: "mainnet" }), { name: "k", value: "v" })
    ).rejects.toMatchObject({ code: "WRONG_NETWORK" })
    expect(loadAccount).not.toHaveBeenCalled()
  })

  it("refuses when offline", async () => {
    onlineManager.setOnline(false)
    await expect(manageData(runtime(), { name: "k", value: "v" })).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    })
    expect(loadAccount).not.toHaveBeenCalled()
  })

  it("refuses without a connected wallet", async () => {
    await expect(
      manageData(runtime({ connected: false }), { name: "k", value: "v" })
    ).rejects.toMatchObject({ code: "WALLET_NOT_CONNECTED" })
  })

  it("surfaces a rejected signature without submitting", async () => {
    signTransaction.mockRejectedValue(new WalletAdapterError("wallet_access_rejected", "Declined"))
    const rt = runtime()
    await expect(manageData(rt, { name: "k", value: "v" })).rejects.toMatchObject({
      code: "WALLET_REQUEST_REJECTED",
    })
    expect(submitTransaction).not.toHaveBeenCalled()
    expect(rt.queryStore.invalidate).not.toHaveBeenCalled()
  })

  it("throws TX_TIMEOUT with the transaction hash on a 504", async () => {
    submitTransaction.mockRejectedValue({ response: { status: 504, data: {} } })
    const error = await manageData(runtime(), { name: "k", value: "v" }).catch(e => e)
    expect(error.code).toBe("TX_TIMEOUT")
    expect(error.hash).toMatch(/^[0-9a-f]{64}$/)
    const signed = TransactionBuilder.fromXdr(signTransaction.mock.calls[0][0], Networks.TESTNET)
    expect(error.hash).toBe(Buffer.from(signed.hash()).toString("hex"))
  })

  it("uses the provider's transactionTimeout for the time bound", async () => {
    const before = Math.floor(Date.now() / 1000)
    await manageData({ ...runtime(), transactionTimeout: 120 }, { name: "k", value: "v" })
    const tx = TransactionBuilder.fromXdr(
      signTransaction.mock.calls[0][0],
      Networks.TESTNET
    ) as Transaction
    expect(Number(tx.timeBounds?.maxTime)).toBeGreaterThanOrEqual(before + 120)
  })
})

describe("account data entries", () => {
  it("fetchAccount decodes data_attr values from base64", async () => {
    ;(getHorizonServer as jest.Mock).mockReturnValue({
      loadAccount: jest.fn().mockResolvedValue({
        ...mockAccountData,
        data_attr: {
          "config.memo_required": btoa("1"),
          greeting: Buffer.from("héllo €", "utf8").toString("base64"),
        },
      }),
    })
    const account = await fetchAccount(runtime().networkConfig, { address: TESTNET_ADDRESS_A })
    expect(account.data).toEqual({ "config.memo_required": "1", greeting: "héllo €" })
  })

  it("is undefined for an account without entries", async () => {
    ;(getHorizonServer as jest.Mock).mockReturnValue({
      loadAccount: jest.fn().mockResolvedValue(mockAccountData),
    })
    const account = await fetchAccount(runtime().networkConfig, { address: TESTNET_ADDRESS_A })
    expect(account.data).toBeUndefined()
  })
})
