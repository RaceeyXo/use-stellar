import type * as Sdk from "@stellar/stellar-sdk"
import type { WalletState } from "../types"
import type { SetOptionsRuntime } from "./setOptions"

// The real SDK, by file path: "@stellar/stellar-sdk" maps to the hand mock.
// The real one lets the tests decode the operations the wallet is asked to sign.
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
const cosigner = key(2)
const backup = key(3)

let accountRecord: {
  signers: { key: string; weight: number; type: string }[]
  thresholds: { low_threshold: number; med_threshold: number; high_threshold: number }
}
let submitResponse: Record<string, unknown> = {}
let submitError: unknown = null
let canSign = true

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  canSignTransactions: () => canSign,
  getHorizonServer: () => ({
    fetchBaseFee: async () => 100,
    loadAccount: async () => Object.assign(new sdk.Account(source, "100"), accountRecord),
    submitTransaction: async () => {
      if (submitError) throw submitError
      return submitResponse
    },
  }),
}))

jest.mock("../wallets", () => {
  const signTransaction = jest.fn(async (xdr: string) => xdr)
  return {
    ...jest.requireActual("../wallets"),
    getWalletAdapter: () => ({
      metadata: { type: "freighter", name: "Freighter", supported: true },
      signTransaction,
    }),
    __mockSignTransaction: signTransaction,
  }
})
const { __mockSignTransaction } = jest.requireMock("../wallets") as {
  __mockSignTransaction: jest.Mock
}

import { setOptions, isSetOptionsSubmissionFailure } from "./setOptions"
import { accountKey } from "../cache/keys"
import { onlineManager } from "../runtime/onlineManager"
import { WalletAdapterError } from "../wallets/types"

function wallet(overrides: Partial<WalletState> = {}): WalletState {
  return {
    connected: true,
    connecting: false,
    address: source,
    network: "testnet",
    wallet: "freighter",
    walletName: "Freighter",
    error: null,
    walletNetwork: "testnet",
    walletNetworkPassphrase: PASSPHRASE,
    ...overrides,
  }
}

function runtime(
  overrides: Partial<SetOptionsRuntime> = {}
): SetOptionsRuntime & { queryStore: { invalidate: jest.Mock } } {
  return {
    network: "testnet",
    networkConfig: {
      network: "testnet",
      horizonUrl: "https://horizon-testnet.stellar.org",
      sorobanUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: PASSPHRASE,
    },
    wallet: wallet(),
    queryStore: { invalidate: jest.fn() },
    ...overrides,
  } as SetOptionsRuntime & { queryStore: { invalidate: jest.Mock } }
}

/** The operations of the transaction the wallet was asked to sign. */
function signedOperations() {
  const xdr = __mockSignTransaction.mock.calls[0][0] as string
  return (sdk.TransactionBuilder.fromXdr(xdr, PASSPHRASE) as Sdk.Transaction).operations
}

beforeEach(() => {
  __mockSignTransaction.mockClear()
  __mockSignTransaction.mockImplementation(async (xdr: string) => xdr)
  // A fresh single-key account: master weight 1, all thresholds 0.
  accountRecord = {
    signers: [{ key: source, weight: 1, type: "ed25519_public_key" }],
    thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  }
  submitResponse = { successful: true, hash: "abc123" }
  submitError = null
  canSign = true
  onlineManager.setOnline(true)
})

describe("actions/setOptions — operations", () => {
  it("adds a signer", async () => {
    await setOptions(runtime(), { signers: [{ key: cosigner, weight: 1 }] })
    expect(signedOperations()).toEqual([
      expect.objectContaining({
        type: "setOptions",
        signer: { ed25519PublicKey: cosigner, weight: 1 },
      }),
    ])
  })

  it("updates and removes signers, one operation each", async () => {
    accountRecord.signers.push(
      { key: cosigner, weight: 1, type: "ed25519_public_key" },
      { key: backup, weight: 1, type: "ed25519_public_key" }
    )
    await setOptions(runtime(), {
      signers: [
        { key: cosigner, weight: 5 },
        { key: backup, weight: 0 },
      ],
    })
    const ops = signedOperations()
    expect(ops).toHaveLength(2)
    expect(ops[0]).toMatchObject({ signer: { ed25519PublicKey: cosigner, weight: 5 } })
    expect(ops[1]).toMatchObject({ signer: { ed25519PublicKey: backup, weight: 0 } })
  })

  it("adds a pre-authorized transaction and a hash signer", async () => {
    const preAuth = sdk.StrKey.encodePreAuthTx(Buffer.alloc(32, 5))
    const hashX = sdk.StrKey.encodeSha256Hash(Buffer.alloc(32, 6))
    await setOptions(runtime(), {
      signers: [
        { key: preAuth, weight: 1 },
        { key: hashX, weight: 1 },
      ],
    })
    const [first, second] = signedOperations() as Sdk.Operation.SetOptions[]
    expect(first.signer).toMatchObject({ weight: 1 })
    expect(Buffer.from((first.signer as { preAuthTx: Buffer }).preAuthTx)).toEqual(
      Buffer.alloc(32, 5)
    )
    expect(Buffer.from((second.signer as { sha256Hash: Buffer }).sha256Hash)).toEqual(
      Buffer.alloc(32, 6)
    )
  })

  it("sets the thresholds and the master weight in one operation", async () => {
    accountRecord.signers.push({ key: cosigner, weight: 2, type: "ed25519_public_key" })
    await setOptions(runtime(), {
      masterWeight: 2,
      thresholds: { low: 1, medium: 2, high: 3 },
    })
    expect(signedOperations()).toEqual([
      expect.objectContaining({
        type: "setOptions",
        masterWeight: 2,
        lowThreshold: 1,
        medThreshold: 2,
        highThreshold: 3,
      }),
    ])
  })

  it("sets and clears the home domain", async () => {
    await setOptions(runtime(), { homeDomain: "example.com" })
    expect(signedOperations()[0]).toMatchObject({ type: "setOptions", homeDomain: "example.com" })

    __mockSignTransaction.mockClear()
    await setOptions(runtime(), { homeDomain: "" })
    expect(signedOperations()[0]).toMatchObject({ type: "setOptions", homeDomain: "" })
  })

  it("invalidates the account after success", async () => {
    const rt = runtime()
    await expect(setOptions(rt, { homeDomain: "example.com" })).resolves.toEqual({
      hash: "abc123",
      status: "success",
    })
    expect(rt.queryStore.invalidate).toHaveBeenCalledWith(
      accountKey(rt.networkConfig.horizonUrl, "testnet", source)
    )
  })

  it.each([
    ["no change", {}],
    ["a weight above 255", { masterWeight: 256 }],
    ["a fractional threshold", { thresholds: { high: 1.5 } }],
    ["a home domain over 32 bytes", { homeDomain: "a".repeat(33) }],
    ["the account's own key as a signer", { signers: [{ key: source, weight: 1 }] }],
    ["a signed payload key", { signers: [{ key: "PABC", weight: 1 }] }],
    [
      "a repeated signer",
      {
        signers: [
          { key: cosigner, weight: 1 },
          { key: cosigner, weight: 2 },
        ],
      },
    ],
  ])("refuses %s before the wallet opens", async (_name, options) => {
    await expect(setOptions(runtime(), options)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })
})

describe("actions/setOptions — lockout", () => {
  it("refuses to disable the only key before the wallet opens", async () => {
    await expect(setOptions(runtime(), { masterWeight: 0 })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.stringContaining("lock the account"),
    })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("refuses a high threshold the signers cannot reach", async () => {
    accountRecord.signers.push({ key: cosigner, weight: 1, type: "ed25519_public_key" })
    await expect(setOptions(runtime(), { thresholds: { high: 3 } })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("refuses removing a signer the high threshold depends on", async () => {
    accountRecord.signers.push({ key: cosigner, weight: 1, type: "ed25519_public_key" })
    accountRecord.thresholds.high_threshold = 2
    await expect(
      setOptions(runtime(), { signers: [{ key: cosigner, weight: 0 }] })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("does not count a hash signer toward the high threshold", async () => {
    const hashX = sdk.StrKey.encodeSha256Hash(Buffer.alloc(32, 6))
    await expect(
      setOptions(runtime(), { masterWeight: 0, signers: [{ key: hashX, weight: 10 }] })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })

  it("allows a change that keeps the high threshold reachable", async () => {
    await expect(
      setOptions(runtime(), {
        masterWeight: 1,
        signers: [{ key: cosigner, weight: 1 }],
        thresholds: { low: 1, medium: 2, high: 2 },
      })
    ).resolves.toMatchObject({ status: "success" })
  })

  it("submits a lockout only with allowLockout: true", async () => {
    await expect(
      setOptions(runtime(), { masterWeight: 0, allowLockout: true })
    ).resolves.toMatchObject({ status: "success" })
    expect(signedOperations()[0]).toMatchObject({ masterWeight: 0 })
  })
})

describe("actions/setOptions — failures", () => {
  it("throws WALLET_NOT_CONNECTED without a connected wallet", async () => {
    await expect(
      setOptions(runtime({ wallet: wallet({ connected: false, address: null }) }), {
        homeDomain: "example.com",
      })
    ).rejects.toMatchObject({ code: "WALLET_NOT_CONNECTED" })
  })

  it("throws WRONG_NETWORK before the wallet opens on a network mismatch", async () => {
    await expect(
      setOptions(runtime({ wallet: wallet({ walletNetwork: "mainnet" }) }), {
        homeDomain: "example.com",
      })
    ).rejects.toMatchObject({ code: "WRONG_NETWORK" })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("fails fast offline", async () => {
    onlineManager.setOnline(false)
    await expect(setOptions(runtime(), { homeDomain: "example.com" })).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      message: expect.stringContaining("offline"),
    })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("refuses to sign outside a browser or native app", async () => {
    canSign = false
    await expect(setOptions(runtime(), { homeDomain: "example.com" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
  })

  it("maps a rejected signature", async () => {
    __mockSignTransaction.mockRejectedValue(
      new WalletAdapterError("wallet_access_rejected", "User declined access")
    )
    await expect(setOptions(runtime(), { homeDomain: "example.com" })).rejects.toMatchObject({
      code: "WALLET_REQUEST_REJECTED",
    })
  })

  it("keeps the transaction hash on a 504", async () => {
    submitError = { response: { status: 504 } }
    const error = await setOptions(runtime(), { homeDomain: "example.com" }).catch(e => e)
    expect(error).toMatchObject({
      code: "TX_TIMEOUT",
      hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
  })

  it("marks an unsuccessful submission and keeps its hash, without invalidating", async () => {
    submitResponse = {
      successful: false,
      hash: "deadbeef",
      extras: { result_codes: { transaction: "tx_bad_auth" } },
    }
    const rt = runtime()
    const error = await setOptions(rt, { homeDomain: "example.com" }).catch(e => e)
    expect(isSetOptionsSubmissionFailure(error)).toBe(true)
    expect(error).toMatchObject({ code: "SIGNING_FAILED", hash: "deadbeef" })
    expect(rt.queryStore.invalidate).not.toHaveBeenCalled()
  })

  it("reports building, signing, submitting, confirming", async () => {
    const phases: string[] = []
    await setOptions({ ...runtime(), onPhase: phase => phases.push(phase) }, { homeDomain: "x" })
    expect(phases).toEqual(["building", "signing", "submitting", "confirming"])
  })
})
