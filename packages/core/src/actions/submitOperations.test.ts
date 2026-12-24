import { Asset, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk"
import type { Transaction } from "@stellar/stellar-sdk"
import { mockAccountData, TESTNET_ADDRESS_A } from "../__mocks__/@stellar/stellar-sdk"
import { canSignTransactions, getHorizonServer } from "../utils"
import { getWalletAdapter } from "../wallets"
import { WalletAdapterError } from "../wallets/types"
import { onlineManager } from "../runtime/onlineManager"
import { accountKey } from "../cache/keys"
import { submitOperations, type SubmitOperationsRuntime } from "./submitOperations"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
  canSignTransactions: jest.fn(),
}))
jest.mock("../wallets")

const HORIZON = "https://horizon-testnet.stellar.org"
const RECIPIENT = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const signTransaction = jest.fn()
const submitTransaction = jest.fn()
const loadAccount = jest.fn()

function runtime(wallet: Partial<SubmitOperationsRuntime["wallet"]> = {}) {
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

const payments = (count: number) =>
  Array.from({ length: count }, () =>
    Operation.payment({ destination: RECIPIENT, asset: Asset.native(), amount: "1" })
  )

describe("actions/submitOperations", () => {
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

  it("sends two operations with one signature and charges the fee for each", async () => {
    const rt = runtime()
    await expect(
      submitOperations(rt, { operations: payments(2), memo: "batch", fee: "200" })
    ).resolves.toEqual({ hash: "tx-hash", status: "success", ledger: 7 })

    expect(signTransaction).toHaveBeenCalledTimes(1)
    expect(submitTransaction).toHaveBeenCalledTimes(1)
    const tx = TransactionBuilder.fromXdr(
      signTransaction.mock.calls[0][0],
      Networks.TESTNET
    ) as Transaction
    expect(tx.operations).toHaveLength(2)
    expect(tx.fee).toBe("400")
    expect(Buffer.from(tx.memo.value as Uint8Array).toString()).toBe("batch")
    for (const address of [TESTNET_ADDRESS_A, RECIPIENT]) {
      expect(rt.queryStore.invalidate).toHaveBeenCalledWith(accountKey(HORIZON, "testnet", address))
    }
  })

  it.each([0, 101])("refuses %i operations with VALIDATION_ERROR", async count => {
    await expect(
      submitOperations(runtime(), { operations: payments(count) })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(loadAccount).not.toHaveBeenCalled()
  })

  const codes = {
    extras: {
      result_codes: { transaction: "tx_failed", operations: ["op_success", "op_underfunded"] },
    },
  }
  it.each([
    [
      "a rejected request",
      () => submitTransaction.mockRejectedValue({ response: { status: 400, data: codes } }),
    ],
    [
      "an unsuccessful response",
      () => submitTransaction.mockResolvedValue({ hash: "h", successful: false, ...codes }),
    ],
  ])("reports which operation failed for %s", async (_label, arrange) => {
    arrange()
    const rt = runtime()
    const error = await submitOperations(rt, { operations: payments(2) }).catch(e => e)
    expect(error).toMatchObject({
      code: "INSUFFICIENT_BALANCE",
      operationIndex: 1,
      operationCode: "op_underfunded",
    })
    expect(error.message).toContain("Operation 1 failed with op_underfunded")
    expect(error.hash).toBeTruthy()
    expect(rt.queryStore.invalidate).not.toHaveBeenCalled()
  })

  it("refuses a wallet on the wrong network", async () => {
    await expect(
      submitOperations(runtime({ walletNetwork: "futurenet" }), { operations: payments(1) })
    ).rejects.toMatchObject({ code: "WRONG_NETWORK" })
    expect(loadAccount).not.toHaveBeenCalled()
  })

  it("refuses when offline", async () => {
    onlineManager.setOnline(false)
    await expect(submitOperations(runtime(), { operations: payments(1) })).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    })
    expect(loadAccount).not.toHaveBeenCalled()
  })

  it("surfaces a rejected signature without submitting", async () => {
    signTransaction.mockRejectedValue(new WalletAdapterError("wallet_access_rejected", "Declined"))
    await expect(submitOperations(runtime(), { operations: payments(1) })).rejects.toMatchObject({
      code: "WALLET_REQUEST_REJECTED",
    })
    expect(submitTransaction).not.toHaveBeenCalled()
  })

  it("throws TX_TIMEOUT with the transaction hash on a 504", async () => {
    submitTransaction.mockRejectedValue({ response: { status: 504, data: {} } })
    const error = await submitOperations(runtime(), { operations: payments(1) }).catch(e => e)
    const signed = TransactionBuilder.fromXdr(signTransaction.mock.calls[0][0], Networks.TESTNET)
    expect(error).toMatchObject({
      code: "TX_TIMEOUT",
      hash: Buffer.from(signed.hash()).toString("hex"),
    })
  })
})
