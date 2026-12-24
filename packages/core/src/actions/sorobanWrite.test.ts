import { createHash } from "crypto"
import {
  rpc,
  xdr,
  TransactionBuilder,
  Networks,
  SorobanDataBuilder,
  Address,
  Keypair,
  authorizeEntry,
} from "@stellar/stellar-sdk"
import { getHorizonServer, canSignTransactions } from "../utils"
import { getWalletAdapter } from "../wallets"
import { accountKey } from "../cache/keys"
import { onlineManager } from "../runtime/onlineManager"
import {
  invokeContract,
  DEFAULT_AUTH_ENTRY_EXPIRY_LEDGERS,
  type SorobanWriteRuntime,
} from "./sorobanWrite"
import type { AuthEntrySignRequest } from "../types"

jest.mock("../utils")
jest.mock("../wallets")

const mockSimulateTransaction = jest.fn()
const mockSendTransaction = jest.fn()
const mockGetTransaction = jest.fn()
const mockAssembleTransaction = jest.fn()

jest.mock("@stellar/stellar-sdk", () => {
  const original = jest.requireActual("@stellar/stellar-sdk")
  return {
    ...original,
    rpc: {
      ...original.rpc,
      Server: jest.fn().mockImplementation(() => ({
        simulateTransaction: mockSimulateTransaction,
        sendTransaction: mockSendTransaction,
        getTransaction: mockGetTransaction,
      })),
      assembleTransaction: (...args: unknown[]) => mockAssembleTransaction(...args),
    },
  }
})

const CONTRACT_ID = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR"
const ADDRESS = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const mockSignTransaction = jest.fn()

const MUXED_ADDRESS = "MCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3WAAAAAAAAAAAA57O2"

function runtime(
  wallet: Partial<SorobanWriteRuntime["wallet"]> = {}
): SorobanWriteRuntime & { queryStore: { invalidate: jest.Mock } } {
  return {
    network: "testnet",
    networkConfig: {
      network: "testnet",
      sorobanUrl: "https://soroban-testnet.stellar.org",
      horizonUrl: "https://horizon-testnet.stellar.org",
      networkPassphrase: Networks.TESTNET,
    },
    wallet: {
      connected: true,
      connecting: false,
      address: ADDRESS,
      network: "testnet",
      wallet: "test-wallet",
      walletName: "Test",
      error: null,
      walletNetwork: "testnet",
      walletNetworkPassphrase: Networks.TESTNET,
      ...wallet,
    },
    queryStore: { invalidate: jest.fn() },
  }
}

function simulationOk() {
  jest.spyOn(rpc.Api, "isSimulationSuccess").mockReturnValue(true)
  jest.spyOn(rpc.Api, "isSimulationError").mockReturnValue(false)
  jest.spyOn(rpc.Api, "isSimulationRestore").mockReturnValue(false)
  mockSimulateTransaction.mockResolvedValue({
    transactionData: new SorobanDataBuilder().build(),
    minResourceFee: "100",
    events: [],
    results: [{ xdr: xdr.ScVal.scvI32(42).toXdr("base64") }],
  })
}

describe("actions/sorobanWrite", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.restoreAllMocks()
    onlineManager.setOnline(true)
    ;(canSignTransactions as jest.Mock).mockReturnValue(true)
    ;(getHorizonServer as jest.Mock).mockReturnValue({
      loadAccount: jest.fn().mockResolvedValue({ sequence: "123" }),
    })
    ;(getWalletAdapter as jest.Mock).mockReturnValue({ signTransaction: mockSignTransaction })
    mockAssembleTransaction.mockReturnValue({ build: () => ({ toXdr: () => "assembled-xdr" }) })
    mockSignTransaction.mockResolvedValue("signed-xdr")
    jest
      .spyOn(TransactionBuilder, "fromXdr")
      .mockReturnValue({ toXdr: () => "signed-xdr" } as unknown as ReturnType<
        typeof TransactionBuilder.fromXdr
      >)
  })

  it("simulates, assembles, signs, sends, polls, decodes, and invalidates the signer's account", async () => {
    simulationOk()
    mockSendTransaction.mockResolvedValue({ status: "PENDING", hash: "tx-hash" })
    mockGetTransaction
      .mockResolvedValueOnce({ status: rpc.Api.GetTransactionStatus.NOT_FOUND })
      .mockResolvedValueOnce({
        status: rpc.Api.GetTransactionStatus.SUCCESS,
        returnValue: xdr.ScVal.scvI32(42),
      })
    jest.useFakeTimers({ doNotFake: ["Date"] })
    const rt = runtime()
    const pending = invokeContract<number>(rt, { contractId: CONTRACT_ID, method: "add" })
    await jest.advanceTimersByTimeAsync(2000)
    jest.useRealTimers()

    await expect(pending).resolves.toEqual({ hash: "tx-hash", result: 42 })
    expect(mockSignTransaction).toHaveBeenCalledWith("assembled-xdr", {
      address: ADDRESS,
      network: "testnet",
      networkPassphrase: Networks.TESTNET,
    })
    expect(rt.queryStore.invalidate).toHaveBeenCalledWith(
      accountKey("https://horizon-testnet.stellar.org", "testnet", ADDRESS)
    )
  })

  const guards: [string, () => void, Partial<SorobanWriteRuntime["wallet"]>, string][] = [
    [
      "not in a browser or React Native",
      () => void (canSignTransactions as jest.Mock).mockReturnValue(false),
      {},
      "VALIDATION_ERROR",
    ],
    ["no wallet", () => undefined, { connected: false }, "WALLET_NOT_CONNECTED"],
    ["wrong network", () => undefined, { walletNetwork: "mainnet" }, "WRONG_NETWORK"],
    ["offline", () => onlineManager.setOnline(false), {}, "NETWORK_ERROR"],
  ]
  it.each(guards)(
    "refuses before any network work when %s",
    async (_name, arrange, wallet, code) => {
      arrange()
      await expect(
        invokeContract(runtime(wallet), { contractId: CONTRACT_ID, method: "add" })
      ).rejects.toMatchObject({ code })
      expect(mockSimulateTransaction).not.toHaveBeenCalled()
    }
  )

  it("rejects an invalid contract id with VALIDATION_ERROR", async () => {
    await expect(
      invokeContract(runtime(), { contractId: "not-a-contract", method: "add" })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })

  it("refuses a muxed (M) source account before touching the network (#739)", async () => {
    const rt = runtime({ address: MUXED_ADDRESS })
    await expect(
      invokeContract(rt, { contractId: CONTRACT_ID, method: "add" })
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.stringContaining("muxed (M)"),
    })
    expect(mockSimulateTransaction).not.toHaveBeenCalled()
    expect(mockSignTransaction).not.toHaveBeenCalled()
  })

  it("surfaces SIMULATION_FAILED and RESTORE_PREAMBLE_REQUIRED", async () => {
    jest.spyOn(rpc.Api, "isSimulationError").mockReturnValueOnce(true)
    mockSimulateTransaction.mockResolvedValue({ error: "boom" })
    await expect(
      invokeContract(runtime(), { contractId: CONTRACT_ID, method: "add" })
    ).rejects.toMatchObject({ code: "SIMULATION_FAILED" })

    jest.spyOn(rpc.Api, "isSimulationError").mockReturnValue(false)
    jest.spyOn(rpc.Api, "isSimulationRestore").mockReturnValue(true)
    await expect(
      invokeContract(runtime(), { contractId: CONTRACT_ID, method: "add" })
    ).rejects.toMatchObject({ code: "RESTORE_PREAMBLE_REQUIRED" })
  })

  it("rethrows a rejected signature without submitting or invalidating", async () => {
    simulationOk()
    const rejected = new Error("User declined")
    mockSignTransaction.mockRejectedValue(rejected)
    const rt = runtime()
    await expect(invokeContract(rt, { contractId: CONTRACT_ID, method: "add" })).rejects.toBe(
      rejected
    )
    expect(mockSendTransaction).not.toHaveBeenCalled()
    expect(rt.queryStore.invalidate).not.toHaveBeenCalled()
  })

  it("throws TX_TIMEOUT with the hash when polling gives up", async () => {
    simulationOk()
    mockSendTransaction.mockResolvedValue({ status: "PENDING", hash: "slow-hash" })
    mockGetTransaction.mockResolvedValue({ status: rpc.Api.GetTransactionStatus.NOT_FOUND })
    await expect(
      invokeContract(runtime(), { contractId: CONTRACT_ID, method: "add", timeout: 1 })
    ).rejects.toMatchObject({ code: "TX_TIMEOUT", hash: "slow-hash" })
  })

  it("throws TRANSACTION_FAILED with the hash for a failed submission or on-chain failure", async () => {
    simulationOk()
    mockSendTransaction.mockResolvedValueOnce({
      hash: "bad-send",
      errorResult: { result: { type: "txBadSeq" } },
    })
    await expect(
      invokeContract(runtime(), { contractId: CONTRACT_ID, method: "add" })
    ).rejects.toMatchObject({ code: "TRANSACTION_FAILED", hash: "bad-send" })

    mockSendTransaction.mockResolvedValueOnce({ status: "PENDING", hash: "bad-chain" })
    mockGetTransaction.mockResolvedValueOnce({
      status: rpc.Api.GetTransactionStatus.FAILED,
      resultXdr: "xdr",
    })
    await expect(
      invokeContract(runtime(), { contractId: CONTRACT_ID, method: "add" })
    ).rejects.toMatchObject({ code: "TRANSACTION_FAILED", hash: "bad-chain" })
  })

  it("reports simulation as building and polling as confirming, in order", async () => {
    simulationOk()
    mockSendTransaction.mockResolvedValue({ status: "PENDING", hash: "tx-hash" })
    const phases: string[] = []
    mockGetTransaction.mockImplementation(async () => {
      phases.push("(poll)")
      return { status: rpc.Api.GetTransactionStatus.SUCCESS, returnValue: xdr.ScVal.scvI32(1) }
    })
    mockSignTransaction.mockImplementation(async () => {
      phases.push("(sign)")
      return "signed-xdr"
    })
    await invokeContract(
      { ...runtime(), onPhase: phase => phases.push(phase) },
      {
        contractId: CONTRACT_ID,
        method: "add",
      }
    )
    expect(phases).toEqual(["building", "signing", "(sign)", "submitting", "confirming", "(poll)"])
  })
})

describe("actions/sorobanWrite — authorization from other accounts", () => {
  // Throwaway testnet key, seeded from 32 bytes of 0x07. Plays the other side of a swap.
  const OTHER_SECRET = "SADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP54X"
  const OTHER = "GDVEU3DD4KOFECV66VIHWEZOYX4ZKR3WV27L464SIIPOU2IUI3JCZA57"
  const LATEST_LEDGER = 1000

  function entryFor(address: string | null): xdr.SorobanAuthorizationEntry {
    const credentials =
      address === null
        ? xdr.SorobanCredentials.sorobanCredentialsSourceAccount()
        : xdr.SorobanCredentials.sorobanCredentialsAddress(
            new xdr.SorobanAddressCredentials({
              address: new Address(address).toScAddress(),
              nonce: 7n,
              signatureExpirationLedger: 0,
              signature: xdr.ScVal.scvVoid(),
            })
          )
    return new xdr.SorobanAuthorizationEntry({
      credentials,
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({
            contractAddress: new Address(CONTRACT_ID).toScAddress(),
            functionName: "swap",
            args: [],
          })
        ),
        subInvocations: [],
      }),
    })
  }

  function simulateWith(auth: xdr.SorobanAuthorizationEntry[]) {
    jest.spyOn(rpc.Api, "isSimulationSuccess").mockReturnValue(true)
    jest.spyOn(rpc.Api, "isSimulationError").mockReturnValue(false)
    jest.spyOn(rpc.Api, "isSimulationRestore").mockReturnValue(false)
    mockSimulateTransaction.mockResolvedValue({
      transactionData: new SorobanDataBuilder().build(),
      minResourceFee: "100",
      events: [],
      latestLedger: LATEST_LEDGER,
      result: { auth, retval: xdr.ScVal.scvVoid() },
    })
  }

  /** The auth entries attached to the n-th simulated transaction. */
  function simulatedAuth(call: number): xdr.SorobanAuthorizationEntry[] {
    const tx = mockSimulateTransaction.mock.calls[call][0]
    return tx.operations[0].auth ?? []
  }

  function signedAddress(entry: xdr.SorobanAuthorizationEntry) {
    const { credentials } = entry
    if (credentials.type !== "sorobanCredentialsAddress")
      throw new Error("expected address credentials")
    return credentials.address
  }

  beforeEach(() => {
    jest.clearAllMocks()
    jest.restoreAllMocks()
    onlineManager.setOnline(true)
    ;(canSignTransactions as jest.Mock).mockReturnValue(true)
    ;(getHorizonServer as jest.Mock).mockReturnValue({
      loadAccount: jest.fn().mockResolvedValue({ sequence: "123" }),
    })
    ;(getWalletAdapter as jest.Mock).mockReturnValue({ signTransaction: mockSignTransaction })
    mockAssembleTransaction.mockReturnValue({ build: () => ({ toXdr: () => "assembled-xdr" }) })
    mockSignTransaction.mockResolvedValue("signed-xdr")
    mockSendTransaction.mockResolvedValue({ status: "PENDING", hash: "tx-hash" })
    mockGetTransaction.mockResolvedValue({ status: rpc.Api.GetTransactionStatus.SUCCESS })
    jest
      .spyOn(TransactionBuilder, "fromXdr")
      .mockReturnValue({ toXdr: () => "signed-xdr" } as unknown as ReturnType<
        typeof TransactionBuilder.fromXdr
      >)
  })

  describe("authSigners: non-Ed25519 contract-account signatures (#741)", () => {
    // A custom account contract whose __check_auth verifies ML-DSA (CAP-87).
    const SMART_ACCOUNT = "CA3D5KRYM6CB7OWQ6TWYRR3Z4T7GNZLKERYNZGGA5SOAOPIFY6YQGAXE"
    // ML-DSA-44 signatures are 2,420 bytes.
    const mlDsaSignature = Uint8Array.from({ length: 2420 }, (_, i) => (i * 31 + 7) % 256)

    function signatureOf(entry: xdr.SorobanAuthorizationEntry): xdr.ScVal {
      return signedAddress(entry).signature
    }

    it("writes a 2,420-byte signature verbatim, keeps the wallet for its own entries, and simulates again", async () => {
      simulateWith([entryFor(ADDRESS), entryFor(SMART_ACCOUNT), entryFor(OTHER)])
      const sign = jest.fn(async (payload: Uint8Array, _entry: xdr.SorobanAuthorizationEntry) => {
        expect(payload).toHaveLength(32)
        return mlDsaSignature
      })
      const keypair = Keypair.fromSecret(OTHER_SECRET)
      const walletSignAuthEntry = jest.fn(async (preimageXdr: string) => {
        const digest = createHash("sha256").update(Buffer.from(preimageXdr, "base64")).digest()
        return Buffer.from(keypair.sign(digest)).toString("base64")
      })
      ;(getWalletAdapter as jest.Mock).mockReturnValue({
        signTransaction: mockSignTransaction,
        signAuthEntry: walletSignAuthEntry,
      })

      await expect(
        invokeContract(runtime(), {
          contractId: CONTRACT_ID,
          method: "swap",
          authSigners: [{ address: SMART_ACCOUNT, sign }],
        })
      ).resolves.toEqual({ hash: "tx-hash", result: undefined })

      expect(sign).toHaveBeenCalledTimes(1)
      expect(sign.mock.calls[0][1]).toBeDefined()
      expect(mockSimulateTransaction).toHaveBeenCalledTimes(2)
      const [own, smart, other] = simulatedAuth(1)

      const smartSignature = signatureOf(smart)
      if (smartSignature.type !== "scvBytes") throw new Error(smartSignature.type)
      const written = smartSignature.bytes.toBytes()
      expect(written).toHaveLength(2420)
      expect(Buffer.from(written).equals(Buffer.from(mlDsaSignature))).toBe(true)

      // The wallet still signs: its own entry through the transaction
      // signature, another G... account's through signAuthEntry.
      expect(signatureOf(own).type).toBe("scvVoid")
      expect(walletSignAuthEntry).toHaveBeenCalledTimes(1)
      expect(walletSignAuthEntry).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ address: OTHER })
      )
      expect(signatureOf(other).type).not.toBe("scvVoid")
      expect(mockSignTransaction).toHaveBeenCalledWith("assembled-xdr", expect.anything())
      expect(mockAssembleTransaction.mock.calls[0][0]).toBe(
        mockSimulateTransaction.mock.calls[1][0]
      )
    })

    it("writes a returned ScVal into the credentials unchanged", async () => {
      simulateWith([entryFor(SMART_ACCOUNT)])
      const custom = xdr.ScVal.scvVec([
        xdr.ScVal.scvSymbol("ml_dsa_44"),
        xdr.ScVal.scvBytes(mlDsaSignature),
      ])

      await invokeContract(runtime(), {
        contractId: CONTRACT_ID,
        method: "swap",
        authSigners: [{ address: SMART_ACCOUNT, sign: () => custom }],
      })

      expect(signatureOf(simulatedAuth(1)[0]).toXdr("base64")).toBe(custom.toXdr("base64"))
    })

    it("names every address that still has no signer", async () => {
      simulateWith([entryFor(SMART_ACCOUNT), entryFor(OTHER)])
      const error = await invokeContract(runtime(), {
        contractId: CONTRACT_ID,
        method: "swap",
      }).catch(caught => caught)
      expect(error).toMatchObject({
        code: "SIGNING_FAILED",
        missingSigners: [SMART_ACCOUNT, OTHER],
      })
      expect(error.message).toContain("authSigners")
      expect(mockSignTransaction).not.toHaveBeenCalled()
    })

    it("rejects a malformed signer before simulating", async () => {
      await expect(
        invokeContract(runtime(), {
          contractId: CONTRACT_ID,
          method: "swap",
          authSigners: [{ address: "not-an-address", sign: async () => mlDsaSignature }],
        })
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
      expect(mockSimulateTransaction).not.toHaveBeenCalled()
    })
  })

  it("signs one extra signer through the callback, then simulates again", async () => {
    simulateWith([entryFor(null), entryFor(OTHER)])
    const signAuthEntry = jest.fn(async (request: AuthEntrySignRequest) =>
      authorizeEntry(
        request.entry,
        Keypair.fromSecret(OTHER_SECRET),
        request.validUntilLedgerSeq,
        request.networkPassphrase
      )
    )

    await expect(
      invokeContract(runtime(), { contractId: CONTRACT_ID, method: "swap", signAuthEntry })
    ).resolves.toEqual({ hash: "tx-hash", result: undefined })

    expect(signAuthEntry).toHaveBeenCalledTimes(1)
    expect(signAuthEntry.mock.calls[0][0]).toMatchObject({
      address: OTHER,
      validUntilLedgerSeq: LATEST_LEDGER + DEFAULT_AUTH_ENTRY_EXPIRY_LEDGERS,
      networkPassphrase: Networks.TESTNET,
    })

    expect(mockSimulateTransaction).toHaveBeenCalledTimes(2)
    const resimulated = simulatedAuth(1)
    expect(resimulated).toHaveLength(2)
    expect(resimulated[0].credentials.type).toBe("sorobanCredentialsSourceAccount")
    const signed = signedAddress(resimulated[1])
    expect(signed.signatureExpirationLedger).toBe(LATEST_LEDGER + DEFAULT_AUTH_ENTRY_EXPIRY_LEDGERS)
    expect(signed.signature.type).not.toBe("scvVoid")
    // The resimulated transaction, not the first one, is assembled and signed.
    expect(mockAssembleTransaction.mock.calls[0][0]).toBe(mockSimulateTransaction.mock.calls[1][0])
    expect(mockSignTransaction).toHaveBeenCalledWith("assembled-xdr", expect.anything())
  })

  it("asks the wallet adapter when no callback signs the entry", async () => {
    simulateWith([entryFor(OTHER)])
    const keypair = Keypair.fromSecret(OTHER_SECRET)
    const walletSignAuthEntry = jest.fn(async (preimageXdr: string) => {
      const digest = createHash("sha256").update(Buffer.from(preimageXdr, "base64")).digest()
      return Buffer.from(keypair.sign(digest)).toString("base64")
    })
    ;(getWalletAdapter as jest.Mock).mockReturnValue({
      signTransaction: mockSignTransaction,
      signAuthEntry: walletSignAuthEntry,
    })

    await invokeContract(runtime(), {
      contractId: CONTRACT_ID,
      method: "swap",
      signAuthEntry: async () => null,
    })

    expect(walletSignAuthEntry).toHaveBeenCalledWith(expect.any(String), {
      address: OTHER,
      network: "testnet",
      networkPassphrase: Networks.TESTNET,
    })
    expect(signedAddress(simulatedAuth(1)[0]).signature.type).not.toBe("scvVoid")
  })

  it("accepts a signed entry returned as base64 XDR and honours a custom expiry", async () => {
    simulateWith([entryFor(OTHER)])
    await invokeContract(runtime(), {
      contractId: CONTRACT_ID,
      method: "swap",
      authEntryExpiryLedgers: 12,
      signAuthEntry: async request =>
        (
          await authorizeEntry(
            request.entry,
            Keypair.fromSecret(OTHER_SECRET),
            request.validUntilLedgerSeq,
            request.networkPassphrase
          )
        ).toXdr("base64"),
    })
    expect(signedAddress(simulatedAuth(1)[0]).signatureExpirationLedger).toBe(LATEST_LEDGER + 12)
  })

  it("fails with an error that names the account whose signature is missing", async () => {
    simulateWith([entryFor(OTHER)])
    const error = await invokeContract(runtime(), {
      contractId: CONTRACT_ID,
      method: "swap",
    }).catch(e => e)
    expect(error.code).toBe("SIGNING_FAILED")
    expect(error.message).toContain(OTHER)
    expect(error.missingSigners).toEqual([OTHER])
    expect(mockSignTransaction).not.toHaveBeenCalled()
    expect(mockSendTransaction).not.toHaveBeenCalled()
  })

  it("treats a wallet signature that does not verify as missing", async () => {
    simulateWith([entryFor(OTHER)])
    ;(getWalletAdapter as jest.Mock).mockReturnValue({
      signTransaction: mockSignTransaction,
      signAuthEntry: jest.fn().mockResolvedValue(Buffer.alloc(64).toString("base64")),
    })
    await expect(
      invokeContract(runtime(), { contractId: CONTRACT_ID, method: "swap" })
    ).rejects.toMatchObject({ code: "SIGNING_FAILED", missingSigners: [OTHER] })
  })

  it("rethrows a rejected wallet prompt for an auth entry", async () => {
    simulateWith([entryFor(OTHER)])
    const rejected = new Error("User declined")
    ;(getWalletAdapter as jest.Mock).mockReturnValue({
      signTransaction: mockSignTransaction,
      signAuthEntry: jest.fn().mockRejectedValue(rejected),
    })
    await expect(
      invokeContract(runtime(), { contractId: CONTRACT_ID, method: "swap" })
    ).rejects.toBe(rejected)
  })

  it("leaves a call whose entries all belong to the source exactly as before", async () => {
    simulateWith([entryFor(null), entryFor(ADDRESS)])
    const signAuthEntry = jest.fn()
    await invokeContract(runtime(), { contractId: CONTRACT_ID, method: "swap", signAuthEntry })
    expect(signAuthEntry).not.toHaveBeenCalled()
    expect(mockSimulateTransaction).toHaveBeenCalledTimes(1)
    expect(mockAssembleTransaction.mock.calls[0][0]).toBe(mockSimulateTransaction.mock.calls[0][0])
  })

  it.each([0, -1, 1.5])("rejects authEntryExpiryLedgers %p", async authEntryExpiryLedgers => {
    await expect(
      invokeContract(runtime(), {
        contractId: CONTRACT_ID,
        method: "swap",
        authEntryExpiryLedgers,
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(mockSimulateTransaction).not.toHaveBeenCalled()
  })
})
