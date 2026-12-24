import type * as Sdk from "@stellar/stellar-sdk"
import type { AddTrustlineOptions, WalletState } from "../types"
import type { AddTrustlineRuntime } from "./addTrustline"

// The real SDK, by file path: "@stellar/stellar-sdk" maps to the hand mock.
// The real one lets the tests decode the operation the wallet is asked to sign.
jest.mock("@stellar/stellar-sdk", () =>
  jest.requireActual("../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js")
)
const sdk = jest.requireActual(
  "../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js"
) as typeof Sdk

const PASSPHRASE = "Test SDF Network ; September 2015"
// Throwaway testnet keys from fixed seeds.
const key = (seed: number) => sdk.Keypair.fromRawEd25519Seed(Buffer.alloc(32, seed)).publicKey()
const source = key(1)
const USDC = { code: "USDC", issuer: key(2) }

let submitResponse: Record<string, unknown> = {}

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  canSignTransactions: () => true,
  getHorizonServer: () => ({
    fetchBaseFee: async () => 100,
    loadAccount: async () => new sdk.Account(source, "100"),
    submitTransaction: async () => submitResponse,
  }),
}))

jest.mock("../wallets", () => {
  const signTransaction = jest.fn(async (xdr: string) => xdr)
  return {
    ...jest.requireActual("../wallets"),
    getWalletAdapter: () => ({ signTransaction }),
    __mockSignTransaction: signTransaction,
  }
})
const { __mockSignTransaction } = jest.requireMock("../wallets") as {
  __mockSignTransaction: jest.Mock
}

import { addTrustline } from "./addTrustline"
import { getLiquidityPoolId } from "./liquidityPool"
import { onlineManager } from "../runtime/onlineManager"

const wallet: WalletState = {
  connected: true,
  connecting: false,
  address: source,
  network: "testnet",
  wallet: "freighter",
  walletName: "Freighter",
  error: null,
  walletNetwork: "testnet",
  walletNetworkPassphrase: PASSPHRASE,
}

const runtime: AddTrustlineRuntime = {
  network: "testnet",
  networkConfig: {
    network: "testnet",
    horizonUrl: "https://horizon-testnet.stellar.org",
    sorobanUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: PASSPHRASE,
  },
  wallet,
  queryStore: { invalidate: jest.fn() },
}

function signedOperation(call = 0) {
  const xdr = __mockSignTransaction.mock.calls[call][0] as string
  const tx = sdk.TransactionBuilder.fromXdr(xdr, PASSPHRASE) as Sdk.Transaction
  return tx.operations[0] as Sdk.Operation.ChangeTrust
}

beforeEach(() => {
  __mockSignTransaction.mockClear()
  submitResponse = { successful: true, hash: "abc123" }
  onlineManager.setOnline(true)
})

describe("actions/addTrustline", () => {
  it("trusts an issued asset, unchanged", async () => {
    await expect(addTrustline(runtime, { asset: USDC, limit: "1000" })).resolves.toEqual({
      hash: "abc123",
      status: "success",
    })
    const op = signedOperation()
    expect(op.type).toBe("changeTrust")
    expect((op.line as Sdk.Asset).equals(new sdk.Asset("USDC", USDC.issuer))).toBe(true)
    expect(op.limit).toBe("1000.0000000")
  })

  it("trusts a liquidity pool's shares", async () => {
    await addTrustline(runtime, { pool: { assetA: "XLM", assetB: USDC } })
    const line = signedOperation().line as Sdk.LiquidityPoolAsset
    expect(line).toBeInstanceOf(sdk.LiquidityPoolAsset)
    expect(line.assetA.isNative()).toBe(true)
    expect(line.assetB.getCode()).toBe("USDC")
    expect(line.fee).toBe(30)
    const params = line.getLiquidityPoolParameters()
    expect(Buffer.from(sdk.getLiquidityPoolId("constant_product", params)).toString("hex")).toBe(
      getLiquidityPoolId({ assetA: "XLM", assetB: USDC })
    )
  })

  it("builds the same pool share trustline for either asset order", async () => {
    await addTrustline(runtime, { pool: { assetA: "XLM", assetB: USDC } })
    await addTrustline(runtime, { pool: { assetA: USDC, assetB: "XLM" } })
    const first = signedOperation(0).line as Sdk.LiquidityPoolAsset
    const second = signedOperation(1).line as Sdk.LiquidityPoolAsset
    expect(first.equals(second)).toBe(true)
  })

  it("refuses XLM, before the wallet opens", async () => {
    await expect(
      addTrustline(runtime, { asset: "XLM" } as unknown as AddTrustlineOptions)
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("refuses a pool of the same asset twice, before the wallet opens", async () => {
    await expect(
      addTrustline(runtime, { pool: { assetA: USDC, assetB: { ...USDC } } })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", isPreflightError: true })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })
})
