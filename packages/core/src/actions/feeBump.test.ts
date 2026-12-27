import {
  Account,
  Asset,
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk"
import { TESTNET_ADDRESS_B } from "../__mocks__/@stellar/stellar-sdk"
import { canSignTransactions, getHorizonServer } from "../utils"
import { getWalletAdapter } from "../wallets"
import { WalletAdapterError } from "../wallets/types"
import { onlineManager } from "../runtime/onlineManager"
import { accountKey } from "../cache/keys"
import { feeBump, innerFeeRate, type FeeBumpRuntime } from "./feeBump"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
  canSignTransactions: jest.fn(),
}))
jest.mock("../wallets")

// Throwaway testnet key, seeded from 32 bytes of 0x07. Never funded on mainnet.
const INNER_SECRET = "SADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP54X"
const TESTNET_ADDRESS_A = "GDVEU3DD4KOFECV66VIHWEZOYX4ZKR3WV27L464SIIPOU2IUI3JCZA57"

const HORIZON = "https://horizon-testnet.stellar.org"
const signTransaction = jest.fn()
const submitTransaction = jest.fn()

/** A payment from A to B, signed by A, bidding `fee` stroops per operation. */
function innerXdr({ fee = "100", sign = true, ops = 1, timeout = 300 } = {}) {
  const builder = new TransactionBuilder(new Account(TESTNET_ADDRESS_A, "100"), {
    fee,
    networkPassphrase: Networks.TESTNET,
  })
  for (let i = 0; i < ops; i++) {
    builder.addOperation(
      Operation.payment({ destination: TESTNET_ADDRESS_B, asset: Asset.native(), amount: "1" })
    )
  }
  const tx = builder.setTimeout(timeout).build()
  if (sign) tx.sign(Keypair.fromSecret(INNER_SECRET))
  return { xdr: tx.toXdr(), hash: Buffer.from(tx.hash()).toString("hex") }
}

function runtime(wallet: Partial<FeeBumpRuntime["wallet"]> = {}) {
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
      address: TESTNET_ADDRESS_B,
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

function signedBump(): FeeBumpTransaction {
  return TransactionBuilder.fromXdr(
    signTransaction.mock.calls[0][0],
    Networks.TESTNET
  ) as FeeBumpTransaction
}

describe("actions/feeBump", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    onlineManager.setOnline(true)
    ;(canSignTransactions as jest.Mock).mockReturnValue(true)
    ;(getHorizonServer as jest.Mock).mockReturnValue({
      submitTransaction,
      fetchBaseFee: jest.fn().mockResolvedValue(100),
    })
    signTransaction.mockImplementation(async (unsigned: string) => unsigned)
    ;(getWalletAdapter as jest.Mock).mockReturnValue({ signTransaction })
  })

  it("wraps a valid inner transaction, submits it and returns both hashes", async () => {
    const inner = innerXdr()
    let outerHash = ""
    submitTransaction.mockImplementation(async (tx: FeeBumpTransaction) => {
      outerHash = Buffer.from(tx.hash()).toString("hex")
      return { hash: outerHash, successful: true }
    })
    const rt = runtime()

    const result = await feeBump(rt, { innerXdr: inner.xdr, fee: "500" })

    expect(result).toEqual({ hash: outerHash, innerHash: inner.hash, status: "success" })
    expect(result.hash).not.toBe(result.innerHash)
    const bump = signedBump()
    expect(bump).toBeInstanceOf(FeeBumpTransaction)
    expect(bump.feeSource).toBe(TESTNET_ADDRESS_B)
    // Rate x (inner operations + 1).
    expect(bump.fee).toBe("1000")
    expect(Buffer.from(bump.innerTransaction.hash()).toString("hex")).toBe(inner.hash)
    expect(rt.queryStore.invalidate).toHaveBeenCalledWith(
      accountKey(HORIZON, "testnet", TESTNET_ADDRESS_B)
    )
    expect(rt.queryStore.invalidate).toHaveBeenCalledWith(
      accountKey(HORIZON, "testnet", TESTNET_ADDRESS_A)
    )
  })

  it("uses the shared fee resolver when no fee is given", async () => {
    submitTransaction.mockResolvedValue({ hash: "h", successful: true })
    await feeBump(runtime(), { innerXdr: innerXdr().xdr })
    // Default 10x the 100 stroop base fee, times two (one op + the bump).
    expect(signedBump().fee).toBe("2000")
  })

  it("refuses a rate below the inner transaction's rate before signing", async () => {
    const error = await feeBump(runtime(), {
      innerXdr: innerXdr({ fee: "300" }).xdr,
      fee: "200",
    }).catch(e => e)
    expect(error.code).toBe("FEE_TOO_LOW")
    expect(error.message).toContain("300")
    expect(signTransaction).not.toHaveBeenCalled()
  })

  it("refuses a rate below the network minimum before signing", async () => {
    await expect(feeBump(runtime(), { innerXdr: innerXdr().xdr, fee: "99" })).rejects.toMatchObject(
      { code: "FEE_TOO_LOW" }
    )
    expect(signTransaction).not.toHaveBeenCalled()
  })

  it("compares per-operation rates for a multi-operation inner transaction", async () => {
    submitTransaction.mockResolvedValue({ hash: "h", successful: true })
    // 3 ops at 200 each: the inner fee is 600, its rate 200.
    const inner = innerXdr({ fee: "200", ops: 3 })
    await expect(feeBump(runtime(), { innerXdr: inner.xdr, fee: "200" })).resolves.toMatchObject({
      status: "success",
    })
    expect(signedBump().fee).toBe("800")
  })

  it.each([
    ["unsigned", () => innerXdr({ sign: false }).xdr],
    ["malformed", () => "not-xdr"],
  ])("refuses %s XDR before signing", async (_label, xdrOf) => {
    await expect(feeBump(runtime(), { innerXdr: xdrOf(), fee: "500" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
    expect(signTransaction).not.toHaveBeenCalled()
  })

  it("refuses an XDR that is already a fee bump", async () => {
    const inner = TransactionBuilder.fromXdr(innerXdr().xdr, Networks.TESTNET)
    const bump = TransactionBuilder.buildFeeBumpTransaction(
      TESTNET_ADDRESS_B,
      "500",
      inner as never,
      Networks.TESTNET
    )
    await expect(feeBump(runtime(), { innerXdr: bump.toXdr(), fee: "500" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
  })

  it("refuses a wallet on the wrong network", async () => {
    await expect(
      feeBump(runtime({ walletNetwork: "mainnet" }), { innerXdr: innerXdr().xdr, fee: "500" })
    ).rejects.toMatchObject({ code: "WRONG_NETWORK" })
    expect(signTransaction).not.toHaveBeenCalled()
  })

  it("refuses when offline", async () => {
    onlineManager.setOnline(false)
    await expect(
      feeBump(runtime(), { innerXdr: innerXdr().xdr, fee: "500" })
    ).rejects.toMatchObject({ code: "NETWORK_ERROR" })
    expect(signTransaction).not.toHaveBeenCalled()
  })

  it("refuses without a connected wallet", async () => {
    await expect(
      feeBump(runtime({ connected: false }), { innerXdr: innerXdr().xdr, fee: "500" })
    ).rejects.toMatchObject({ code: "WALLET_NOT_CONNECTED" })
  })

  it("surfaces a rejected signature without submitting", async () => {
    signTransaction.mockRejectedValue(new WalletAdapterError("wallet_access_rejected", "Declined"))
    await expect(
      feeBump(runtime(), { innerXdr: innerXdr().xdr, fee: "500" })
    ).rejects.toMatchObject({ code: "WALLET_REQUEST_REJECTED" })
    expect(submitTransaction).not.toHaveBeenCalled()
  })

  it("throws TX_TIMEOUT with the outer and inner hashes on a 504", async () => {
    const inner = innerXdr()
    submitTransaction.mockRejectedValue({ response: { status: 504, data: {} } })
    const error = await feeBump(runtime(), { innerXdr: inner.xdr, fee: "500" }).catch(e => e)
    expect(error.code).toBe("TX_TIMEOUT")
    expect(error.hash).toBe(Buffer.from(signedBump().hash()).toString("hex"))
    expect(error.innerHash).toBe(inner.hash)
  })

  it("refuses an inner transaction whose time bounds have passed", async () => {
    jest.useFakeTimers({ now: Date.now() })
    const inner = innerXdr({ timeout: 10 })
    jest.setSystemTime(Date.now() + 60_000)
    try {
      await expect(feeBump(runtime(), { innerXdr: inner.xdr, fee: "500" })).rejects.toMatchObject({
        code: "TX_EXPIRED",
      })
    } finally {
      jest.useRealTimers()
    }
  })

  it("innerFeeRate divides the fee by the operation count", () => {
    const tx = TransactionBuilder.fromXdr(innerXdr({ fee: "250", ops: 2 }).xdr, Networks.TESTNET)
    expect(innerFeeRate(tx as never)).toBe(BigInt(250))
  })
})
