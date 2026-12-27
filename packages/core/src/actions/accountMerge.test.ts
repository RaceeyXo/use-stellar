import { Account, Networks, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk"
import { accountMerge, getAccountMergeBlockers, type AccountMergeRuntime } from "./accountMerge"
import { canSignTransactions, getHorizonServer } from "../utils"
import { getWalletAdapter } from "../wallets"
import { onlineManager } from "../runtime/onlineManager"
import { NETWORK_CONFIGS } from "../types"
import { accountKey } from "../cache/keys"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
  canSignTransactions: jest.fn(() => true),
}))
jest.mock("../wallets", () => ({ getWalletAdapter: jest.fn() }))

// Testnet addresses only.
const source = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const destination = "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO"
const issuer = "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS"

interface FakeAccount {
  account_id: string
  balances: {
    asset_type: string
    asset_code?: string
    asset_issuer?: string
    liquidity_pool_id?: string
    balance: string
  }[]
  signers: { key: string; weight: number }[]
  data_attr: Record<string, string>
  num_sponsoring: number
}

const cleanAccount = (): FakeAccount => ({
  account_id: source,
  balances: [{ asset_type: "native", balance: "100.0000000" }],
  signers: [{ key: source, weight: 1 }],
  data_attr: {},
  num_sponsoring: 0,
})

const sign = jest.fn(async (txXdr: string) => txXdr)
const submit = jest.fn()
const offersCall = jest.fn()
const invalidate = jest.fn()
const invalidatePrefix = jest.fn()
let sourceAccount: FakeAccount
let destinationExists: boolean
let runtime: AccountMergeRuntime

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(onlineManager, "isOnline").mockReturnValue(true)
  sourceAccount = cleanAccount()
  destinationExists = true
  runtime = {
    network: "testnet",
    networkConfig: NETWORK_CONFIGS.testnet,
    wallet: {
      connected: true,
      connecting: false,
      address: source,
      wallet: "freighter",
      network: "testnet",
      walletName: "Freighter",
      error: null,
      walletNetwork: "testnet",
      walletNetworkPassphrase: Networks.TESTNET,
    },
    queryStore: { invalidate, invalidatePrefix },
  }
  ;(getWalletAdapter as jest.Mock).mockReturnValue({ signTransaction: sign })
  ;(getHorizonServer as jest.Mock).mockReturnValue({
    loadAccount: async (id: string) => {
      if (id === source) return Object.assign(new Account(source, "123"), sourceAccount)
      if (destinationExists) return new Account(id, "5")
      throw { response: { status: 404 } }
    },
    offers: () => ({ forAccount: () => ({ limit: () => ({ call: offersCall }) }) }),
    fetchBaseFee: async () => 100,
    submitTransaction: submit,
  })
  offersCall.mockResolvedValue({ records: [] })
  submit.mockResolvedValue({ hash: "merged", successful: true, ledger: 11 })
})
afterEach(() => jest.restoreAllMocks())

const signedOp = () =>
  TransactionBuilder.fromXdr(sign.mock.calls[0][0], Networks.TESTNET).operations[0]

test("merges a clean account and reports it closed", async () => {
  const result = await accountMerge(runtime, { destination })
  expect(signedOp()).toMatchObject({ type: "accountMerge", destination })
  expect(result).toEqual({ hash: "merged", status: "success", ledger: 11, closedAccount: source })
  expect(invalidatePrefix).toHaveBeenCalledWith(
    accountKey(runtime.networkConfig.horizonUrl, "testnet", source)
  )
  expect(invalidatePrefix).toHaveBeenCalledWith(
    accountKey(runtime.networkConfig.horizonUrl, "testnet", destination)
  )
})

test("an unsuccessful result does not report the account closed", async () => {
  submit.mockResolvedValueOnce({ hash: "bad", successful: false, ledger: 12 })
  await expect(accountMerge(runtime, { destination })).resolves.toEqual({
    hash: "bad",
    status: "failed",
    ledger: 12,
    closedAccount: null,
  })
})

describe("blockers", () => {
  const expectBlocked = async (message: RegExp, kind: string) => {
    const error = await accountMerge(runtime, { destination }).catch(e => e)
    expect(error).toMatchObject({ code: "VALIDATION_ERROR" })
    expect(error.message).toMatch(message)
    expect((error.raw as { blockers: { kind: string }[] }).blockers.map(b => b.kind)).toContain(
      kind
    )
    expect(sign).not.toHaveBeenCalled()
  }

  test("a trustline blocks the merge", async () => {
    sourceAccount.balances.push({
      asset_type: "credit_alphanum4",
      asset_code: "USD",
      asset_issuer: issuer,
      balance: "0.0000000",
    })
    await expectBlocked(/trustline for USD/, "trustline")
  })

  test("a pool share trustline blocks the merge", async () => {
    sourceAccount.balances.push({
      asset_type: "liquidity_pool_shares",
      liquidity_pool_id: "d".repeat(64),
      balance: "1.0000000",
    })
    await expectBlocked(/liquidity pool/, "trustline")
  })

  test("an open offer blocks the merge", async () => {
    offersCall.mockResolvedValueOnce({ records: [{ id: "1" }, { id: "2" }] })
    await expectBlocked(/2 open offers/, "offers")
  })

  test("a data entry blocks the merge", async () => {
    sourceAccount.data_attr = { profile: "aGVsbG8=" }
    await expectBlocked(/data entry "profile"/, "data_entry")
  })

  test("an extra signer blocks the merge", async () => {
    sourceAccount.signers.push({ key: issuer, weight: 1 })
    await expectBlocked(new RegExp(`signer ${issuer}`), "signer")
  })

  test("sponsoring other entries blocks the merge", async () => {
    sourceAccount.num_sponsoring = 3
    await expectBlocked(/sponsors 3/, "sponsoring")
  })

  test("lists every blocker at once", () => {
    sourceAccount.data_attr = { a: "", b: "" }
    sourceAccount.signers.push({ key: issuer, weight: 1 })
    expect(getAccountMergeBlockers(sourceAccount, 1)).toEqual([
      { kind: "offers", count: 1 },
      { kind: "data_entry", name: "a" },
      { kind: "data_entry", name: "b" },
      { kind: "signer", key: issuer },
    ])
  })

  test("a clean account has no blockers", () => {
    expect(getAccountMergeBlockers(cleanAccount(), 0)).toEqual([])
  })
})

test("merging into itself is refused before signing", async () => {
  await expect(accountMerge(runtime, { destination: source })).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.stringMatching(/itself/),
  })
  expect(sign).not.toHaveBeenCalled()
})

test("merging into a missing account is refused before signing", async () => {
  destinationExists = false
  await expect(accountMerge(runtime, { destination })).rejects.toMatchObject({
    code: "DESTINATION_NOT_FOUND",
  })
  expect(sign).not.toHaveBeenCalled()
})

test("an invalid destination is refused before any request", async () => {
  await expect(accountMerge(runtime, { destination: "nope" })).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
  })
  expect(sign).not.toHaveBeenCalled()
})

test("a disconnected wallet never signs", async () => {
  runtime.wallet = { ...runtime.wallet, connected: false, address: null }
  await expect(accountMerge(runtime, { destination })).rejects.toMatchObject({
    code: "WALLET_NOT_CONNECTED",
  })
  expect(sign).not.toHaveBeenCalled()
})

test("a wrong network never signs", async () => {
  runtime.wallet = { ...runtime.wallet, walletNetwork: "mainnet" }
  await expect(accountMerge(runtime, { destination })).rejects.toMatchObject({
    code: "WRONG_NETWORK",
  })
  expect(sign).not.toHaveBeenCalled()
})

test("an offline device never signs", async () => {
  ;(onlineManager.isOnline as jest.Mock).mockReturnValue(false)
  await expect(accountMerge(runtime, { destination })).rejects.toMatchObject({
    code: "NETWORK_ERROR",
  })
  expect(sign).not.toHaveBeenCalled()
})

test("a rejected signature is typed and nothing is submitted", async () => {
  sign.mockRejectedValueOnce(new Error("User declined"))
  await expect(accountMerge(runtime, { destination })).rejects.toMatchObject({
    code: "WALLET_REQUEST_REJECTED",
  })
  expect(submit).not.toHaveBeenCalled()
  expect(invalidatePrefix).not.toHaveBeenCalled()
})

test("a 504 gives TX_TIMEOUT with the transaction hash", async () => {
  submit.mockRejectedValueOnce({ response: { status: 504 } })
  const error = await accountMerge(runtime, { destination }).catch(e => e)
  expect(error).toMatchObject({ code: "TX_TIMEOUT" })
  const signed = TransactionBuilder.fromXdr(sign.mock.calls[0][0], Networks.TESTNET)
  expect(error.hash).toBe(Buffer.from(signed.hash()).toString("hex"))
})

test("honours the fee and the transaction timeout", async () => {
  runtime.transactionTimeout = 90
  await accountMerge(runtime, { destination, fee: "4321" })
  const tx = TransactionBuilder.fromXdr(sign.mock.calls[0][0], Networks.TESTNET) as Transaction
  expect(String(tx.fee)).toBe("4321")
  expect(Number(tx.timeBounds!.maxTime) - Math.floor(Date.now() / 1000)).toBeGreaterThan(80)
})

// #735: a browser or React Native can sign; a server render cannot. The check
// is the action's, so every adapter (React, React Native, Vue, Svelte) gets it.
it("rejects during server rendering with VALIDATION_ERROR before building anything", async () => {
  ;(canSignTransactions as jest.Mock).mockReturnValueOnce(false)
  await expect(accountMerge(runtime, { destination })).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.stringMatching(/only available in the browser or React Native/),
  })
  expect(getHorizonServer).not.toHaveBeenCalled()
})
