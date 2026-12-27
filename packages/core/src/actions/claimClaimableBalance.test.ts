import type * as Sdk from "@stellar/stellar-sdk"
import type { WalletState } from "../types"
import type { ClaimClaimableBalanceRuntime } from "./claimClaimableBalance"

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
const claimant = key(1)
const issuer = key(2)
const sponsor = key(3)
const balanceId = (n: number) => "00000000" + n.toString(16).padStart(64, "0")

let accountBalances: Record<string, string>[] = []
let balanceRecords: Record<string, { id: string; asset: string; sponsor?: string }> = {}
let submitResponse: Record<string, unknown> = {}
let submitError: unknown = null

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  canSignTransactions: () => true,
  getHorizonServer: () => ({
    fetchBaseFee: async () => 100,
    loadAccount: async () =>
      Object.assign(new sdk.Account(claimant, "100"), { balances: accountBalances }),
    claimableBalances: () => ({
      claimableBalance: (id: string) => ({
        call: async () => {
          const record = balanceRecords[id]
          if (!record) throw { response: { status: 404, data: {} } }
          return record
        },
      }),
    }),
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

import {
  claimClaimableBalance,
  isClaimSubmissionFailure,
  MAX_CLAIMS_PER_TRANSACTION,
} from "./claimClaimableBalance"
import { accountKey, claimableBalanceKey } from "../cache/keys"
import { onlineManager } from "../runtime/onlineManager"
import { WalletAdapterError } from "../wallets/types"

function wallet(overrides: Partial<WalletState> = {}): WalletState {
  return {
    connected: true,
    connecting: false,
    address: claimant,
    network: "testnet",
    wallet: "freighter",
    walletName: "Freighter",
    error: null,
    walletNetwork: "testnet",
    walletNetworkPassphrase: PASSPHRASE,
    ...overrides,
  }
}

type TestRuntime = ClaimClaimableBalanceRuntime & {
  queryStore: { invalidate: jest.Mock; invalidatePrefix: jest.Mock }
}

function runtime(overrides: Partial<ClaimClaimableBalanceRuntime> = {}): TestRuntime {
  return {
    network: "testnet",
    networkConfig: {
      network: "testnet",
      horizonUrl: "https://horizon-testnet.stellar.org",
      sorobanUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: PASSPHRASE,
    },
    wallet: wallet(),
    queryStore: { invalidate: jest.fn(), invalidatePrefix: jest.fn() },
    ...overrides,
  } as TestRuntime
}

function signedOperations() {
  const xdr = __mockSignTransaction.mock.calls[0][0] as string
  return (sdk.TransactionBuilder.fromXdr(xdr, PASSPHRASE) as Sdk.Transaction).operations
}

function addBalance(n: number, asset = "native", owner?: string) {
  const id = balanceId(n)
  balanceRecords[id] = { id, asset, sponsor: owner }
  return id
}

beforeEach(() => {
  __mockSignTransaction.mockClear()
  __mockSignTransaction.mockImplementation(async (xdr: string) => xdr)
  accountBalances = [{ asset_type: "native", balance: "100" }]
  balanceRecords = {}
  submitResponse = { successful: true, hash: "abc123" }
  submitError = null
  onlineManager.setOnline(true)
})

describe("actions/claimClaimableBalance", () => {
  it("claims one balance", async () => {
    const id = addBalance(1)
    await expect(claimClaimableBalance(runtime(), { balanceId: id })).resolves.toEqual({
      hash: "abc123",
      status: "success",
    })
    expect(signedOperations()).toEqual([
      expect.objectContaining({ type: "claimClaimableBalance", balanceId: id }),
    ])
  })

  it("claims several balances in one transaction", async () => {
    const ids = [addBalance(1), addBalance(2), addBalance(3)]
    await claimClaimableBalance(runtime(), { balanceId: ids })
    expect(__mockSignTransaction).toHaveBeenCalledTimes(1)
    expect(
      signedOperations().map(op => (op as Sdk.Operation.ClaimClaimableBalance).balanceId)
    ).toEqual(ids)
  })

  it("claims up to the 100 operation limit, and refuses more", async () => {
    const ids = Array.from({ length: MAX_CLAIMS_PER_TRANSACTION }, (_, i) => addBalance(i + 1))
    await claimClaimableBalance(runtime(), { balanceId: ids })
    expect(signedOperations()).toHaveLength(100)

    __mockSignTransaction.mockClear()
    await expect(
      claimClaimableBalance(runtime(), { balanceId: [...ids, addBalance(101)] })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it.each([
    ["an empty list", []],
    ["a malformed id", "abc"],
    ["a repeated id", [balanceId(1), balanceId(1)]],
  ])("refuses %s", async (_name, ids) => {
    await expect(claimClaimableBalance(runtime(), { balanceId: ids })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    })
  })

  it("invalidates the claimant's account and claimable balances, and the sponsor's account", async () => {
    const id = addBalance(1, "native", sponsor)
    const rt = runtime()
    await claimClaimableBalance(rt, { balanceId: id })

    const horizon = rt.networkConfig.horizonUrl
    const prefixes = rt.queryStore.invalidatePrefix.mock.calls.map(([prefix]) => prefix)
    expect(prefixes).toContainEqual(claimableBalanceKey(horizon, "testnet", claimant))
    expect(prefixes).toContainEqual(accountKey(horizon, "testnet", claimant))
    expect(prefixes).toContainEqual(accountKey(horizon, "testnet", sponsor))
  })

  it("returns NO_TRUSTLINE for an issued asset the account does not trust, before the wallet opens", async () => {
    const id = addBalance(1, `USDC:${issuer}`)
    await expect(claimClaimableBalance(runtime(), { balanceId: id })).rejects.toMatchObject({
      code: "NO_TRUSTLINE",
      message: expect.stringContaining("USDC"),
    })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("claims an issued asset once the account trusts it", async () => {
    accountBalances.push({
      asset_type: "credit_alphanum4",
      asset_code: "USDC",
      asset_issuer: issuer,
    })
    const id = addBalance(1, `USDC:${issuer}`)
    await expect(claimClaimableBalance(runtime(), { balanceId: id })).resolves.toMatchObject({
      status: "success",
    })
  })

  it("maps op_no_trust from the network to NO_TRUSTLINE", async () => {
    const id = addBalance(1)
    submitResponse = {
      successful: false,
      hash: "deadbeef",
      extras: { result_codes: { transaction: "tx_failed", operations: ["op_no_trust"] } },
    }
    const error = await claimClaimableBalance(runtime(), { balanceId: id }).catch(e => e)
    expect(isClaimSubmissionFailure(error)).toBe(true)
    expect(error).toMatchObject({ code: "NO_TRUSTLINE", hash: "deadbeef" })
  })

  it("returns NOT_FOUND for an unknown balance", async () => {
    await expect(
      claimClaimableBalance(runtime(), { balanceId: balanceId(9) })
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("throws WALLET_NOT_CONNECTED without a connected wallet", async () => {
    await expect(
      claimClaimableBalance(runtime({ wallet: wallet({ connected: false, address: null }) }), {
        balanceId: addBalance(1),
      })
    ).rejects.toMatchObject({ code: "WALLET_NOT_CONNECTED" })
  })

  it("throws WRONG_NETWORK before the wallet opens on a network mismatch", async () => {
    await expect(
      claimClaimableBalance(runtime({ wallet: wallet({ walletNetwork: "mainnet" }) }), {
        balanceId: addBalance(1),
      })
    ).rejects.toMatchObject({ code: "WRONG_NETWORK" })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("fails fast offline", async () => {
    onlineManager.setOnline(false)
    await expect(
      claimClaimableBalance(runtime(), { balanceId: addBalance(1) })
    ).rejects.toMatchObject({ code: "NETWORK_ERROR", message: expect.stringContaining("offline") })
    expect(__mockSignTransaction).not.toHaveBeenCalled()
  })

  it("maps a rejected signature", async () => {
    __mockSignTransaction.mockRejectedValue(
      new WalletAdapterError("wallet_access_rejected", "User declined access")
    )
    await expect(
      claimClaimableBalance(runtime(), { balanceId: addBalance(1) })
    ).rejects.toMatchObject({ code: "WALLET_REQUEST_REJECTED" })
  })

  it("keeps the transaction hash on a 504, without invalidating", async () => {
    submitError = { response: { status: 504 } }
    const rt = runtime()
    const error = await claimClaimableBalance(rt, { balanceId: addBalance(1) }).catch(e => e)
    expect(error).toMatchObject({
      code: "TX_TIMEOUT",
      hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
    expect(rt.queryStore.invalidatePrefix).not.toHaveBeenCalled()
  })

  it("reports building, signing, submitting, confirming", async () => {
    const phases: string[] = []
    await claimClaimableBalance(
      { ...runtime(), onPhase: phase => phases.push(phase) },
      { balanceId: addBalance(1) }
    )
    expect(phases).toEqual(["building", "signing", "submitting", "confirming"])
  })
})
