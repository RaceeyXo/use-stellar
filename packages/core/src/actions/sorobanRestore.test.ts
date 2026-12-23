import { Networks, SorobanDataBuilder, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk"
import type { Transaction } from "@stellar/stellar-sdk"
import { mockAccountData, TESTNET_ADDRESS_A } from "../__mocks__/@stellar/stellar-sdk"
import { canSignTransactions, getHorizonServer } from "../utils"
import { getWalletAdapter } from "../wallets"
import { createStellarError } from "../errors"
import { onlineManager } from "../runtime/onlineManager"
import { invokeContract, type SorobanWriteRuntime } from "./sorobanWrite"
import { restoreContractData } from "./sorobanRestore"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
  canSignTransactions: jest.fn(),
}))
jest.mock("../wallets")

const CONTRACT_ID = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR"
const server = {
  simulateTransaction: jest.fn(),
  sendTransaction: jest.fn(),
  getTransaction: jest.fn(),
}
const signTransaction = jest.fn()

const runtime: SorobanWriteRuntime = {
  network: "testnet",
  networkConfig: {
    network: "testnet",
    horizonUrl: "https://horizon-testnet.stellar.org",
    sorobanUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: Networks.TESTNET,
  },
  wallet: {
    connected: true,
    connecting: false,
    address: TESTNET_ADDRESS_A,
    network: "testnet",
    wallet: "freighter",
    walletName: "Freighter",
    error: null,
    walletNetwork: "testnet",
    walletNetworkPassphrase: Networks.TESTNET,
  },
}

const simulation = {
  _parsed: true,
  id: "1",
  latestLedger: 100,
  events: [],
  transactionData: new SorobanDataBuilder(),
  minResourceFee: "100",
  result: { auth: [], retval: xdr.ScVal.scvVoid() },
}
const archived = {
  ...simulation,
  restorePreamble: {
    minResourceFee: "5000",
    transactionData: new SorobanDataBuilder(),
  },
}
const archivedError = () =>
  createStellarError("RESTORE_PREAMBLE_REQUIRED", undefined, { raw: archived })

describe("actions/sorobanRestore", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    onlineManager.setOnline(true)
    ;(rpc.Server as unknown as jest.Mock).mockImplementation(() => server)
    ;(canSignTransactions as jest.Mock).mockReturnValue(true)
    ;(getHorizonServer as jest.Mock).mockReturnValue({
      loadAccount: jest.fn().mockResolvedValue({ ...mockAccountData, sequence: "100" }),
    })
    signTransaction.mockImplementation(async (unsigned: string) => unsigned)
    ;(getWalletAdapter as jest.Mock).mockReturnValue({ signTransaction })
    server.sendTransaction.mockResolvedValue({ status: "PENDING", hash: "tx-hash" })
    server.getTransaction.mockResolvedValue({
      status: rpc.Api.GetTransactionStatus.SUCCESS,
      ledger: 7,
    })
  })

  it("restores from the error, after which the original call succeeds", async () => {
    server.simulateTransaction.mockResolvedValueOnce(archived).mockResolvedValue(simulation)
    const call = { contractId: CONTRACT_ID, method: "bump" }

    const error = await invokeContract(runtime, call).catch(e => e)
    expect(error.code).toBe("RESTORE_PREAMBLE_REQUIRED")
    expect(signTransaction).not.toHaveBeenCalled()

    await expect(restoreContractData(runtime, error)).resolves.toEqual({
      hash: "tx-hash",
      status: "success",
      ledger: 7,
    })
    const tx = TransactionBuilder.fromXDR(
      signTransaction.mock.calls[0][0],
      Networks.TESTNET
    ) as Transaction
    expect(tx.operations.map(op => op.type)).toEqual(["restoreFootprint"])
    // The 100 stroop inclusion fee plus the simulated resource fee, once.
    expect(tx.fee).toBe("5100")

    await expect(invokeContract(runtime, call)).resolves.toMatchObject({ hash: "tx-hash" })
  })

  it("refuses any other error with VALIDATION_ERROR", async () => {
    await expect(
      restoreContractData(runtime, createStellarError("SIMULATION_FAILED"))
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(signTransaction).not.toHaveBeenCalled()
  })

  it("rethrows a rejected signature without sending", async () => {
    const rejected = new Error("User declined access")
    signTransaction.mockRejectedValue(rejected)
    await expect(restoreContractData(runtime, archivedError())).rejects.toBe(rejected)
    expect(server.sendTransaction).not.toHaveBeenCalled()
  })

  it("reports an on-chain failure with the hash", async () => {
    server.getTransaction.mockResolvedValue({
      status: rpc.Api.GetTransactionStatus.FAILED,
      resultXdr: "AAAA",
    })
    await expect(restoreContractData(runtime, archivedError())).rejects.toMatchObject({
      code: "TRANSACTION_FAILED",
      hash: "tx-hash",
    })
  })

  it("reports TX_TIMEOUT with the hash when polling gives up", async () => {
    server.getTransaction.mockResolvedValue({ status: rpc.Api.GetTransactionStatus.NOT_FOUND })
    await expect(
      restoreContractData(runtime, archivedError(), { timeout: 1 })
    ).rejects.toMatchObject({ code: "TX_TIMEOUT", hash: "tx-hash" })
  })
})
