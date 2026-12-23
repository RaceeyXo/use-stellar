import { Account, Networks, TransactionBuilder, type Transaction, xdr } from "@stellar/stellar-sdk"
import {
  createClaimableBalance,
  type CreateClaimableBalanceRuntime,
} from "./createClaimableBalance"
import { canSignTransactions, getHorizonServer } from "../utils"
import { getWalletAdapter } from "../wallets"
import { onlineManager } from "../runtime/onlineManager"
import { NETWORK_CONFIGS, type CreateClaimableBalanceOptions } from "../types"
import { accountKey, claimableBalanceKey } from "../cache/keys"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: jest.fn(),
  canSignTransactions: jest.fn(() => true),
}))
jest.mock("../wallets", () => ({ getWalletAdapter: jest.fn() }))

// Testnet addresses only.
const source = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const claimantA = "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO"
const claimantB = "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS"

const sign = jest.fn(async (txXdr: string) => txXdr)
const submit = jest.fn()
const invalidate = jest.fn()
const invalidatePrefix = jest.fn()
let runtime: CreateClaimableBalanceRuntime

const options = (changes: Partial<CreateClaimableBalanceOptions> = {}) => ({
  asset: "XLM" as const,
  amount: "5",
  claimants: [{ destination: claimantA }],
  ...changes,
})

const signedTx = (index = 0) =>
  TransactionBuilder.fromXDR(sign.mock.calls[index][0], Networks.TESTNET) as Transaction
const predicates = (index = 0) =>
  (
    signedTx(index).operations[0] as unknown as { claimants: { predicate: xdr.ClaimPredicate }[] }
  ).claimants.map(c => c.predicate)

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(onlineManager, "isOnline").mockReturnValue(true)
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
    loadAccount: async () => new Account(source, "123"),
    fetchBaseFee: async () => 100,
    submitTransaction: submit,
  })
  submit.mockResolvedValue({ hash: "claimable", successful: true, ledger: 9 })
})
afterEach(() => jest.restoreAllMocks())

test("creates the balance and returns the ID of the new balance", async () => {
  const result = await createClaimableBalance(runtime, options())
  const tx = signedTx()
  expect(tx.operations[0]).toMatchObject({ type: "createClaimableBalance", amount: "5.0000000" })
  expect(result).toEqual({
    hash: "claimable",
    status: "success",
    ledger: 9,
    balanceId: tx.getClaimableBalanceId(0),
  })
  expect(result.balanceId).toMatch(/^00000000[a-f0-9]{64}$/)
  expect(invalidatePrefix).toHaveBeenCalledWith(
    accountKey(runtime.networkConfig.horizonUrl, "testnet", source)
  )
  expect(invalidatePrefix).toHaveBeenCalledWith(
    claimableBalanceKey(runtime.networkConfig.horizonUrl, "testnet", claimantA)
  )
})

test("an unconditional claimant builds the unconditional predicate", async () => {
  await createClaimableBalance(
    runtime,
    options({ claimants: [{ destination: claimantA, condition: { type: "unconditional" } }] })
  )
  expect(predicates()[0].switch()).toBe(xdr.ClaimPredicateType.claimPredicateUnconditional())
})

test("a before condition builds an absolute before predicate in seconds", async () => {
  const date = new Date(Date.now() + 86_400_000)
  await createClaimableBalance(
    runtime,
    options({ claimants: [{ destination: claimantA, condition: { type: "before", date } }] })
  )
  const predicate = predicates()[0]
  expect(predicate.switch()).toBe(xdr.ClaimPredicateType.claimPredicateBeforeAbsoluteTime())
  expect(predicate.absBefore().toString()).toBe(String(Math.floor(date.getTime() / 1000)))
})

test("an after condition builds not(before) with the date in seconds", async () => {
  const date = "2030-01-01T00:00:00Z"
  await createClaimableBalance(
    runtime,
    options({ claimants: [{ destination: claimantA, condition: { type: "after", date } }] })
  )
  const predicate = predicates()[0]
  expect(predicate.switch()).toBe(xdr.ClaimPredicateType.claimPredicateNot())
  const inner = predicate.notPredicate()!
  expect(inner.switch()).toBe(xdr.ClaimPredicateType.claimPredicateBeforeAbsoluteTime())
  expect(inner.absBefore().toString()).toBe(String(Date.parse(date) / 1000))
})

test("accepts ten claimants", async () => {
  const claimants = Array.from({ length: 10 }, (_, i) => ({
    destination: i % 2 ? claimantA : claimantB,
    condition: { type: "after" as const, date: new Date(Date.UTC(2030, 0, i + 1)) },
  }))
  await expect(createClaimableBalance(runtime, options({ claimants }))).resolves.toMatchObject({
    status: "success",
  })
  expect(predicates()).toHaveLength(10)
})

test.each([
  ["no claimants", { claimants: [] }],
  [
    "more than 10 claimants",
    { claimants: Array.from({ length: 11 }, () => ({ destination: claimantA })) },
  ],
  ["an invalid destination", { claimants: [{ destination: "not-an-address" }] }],
  [
    "a contract destination",
    { claimants: [{ destination: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC" }] },
  ],
  [
    "a date in the past for before",
    {
      claimants: [
        { destination: claimantA, condition: { type: "before" as const, date: "2001-01-01" } },
      ],
    },
  ],
  [
    "an invalid date",
    {
      claimants: [{ destination: claimantA, condition: { type: "after" as const, date: "soon" } }],
    },
  ],
  [
    "an unknown condition",
    {
      claimants: [
        {
          destination: claimantA,
          condition: { type: "whenever" } as unknown as { type: "unconditional" },
        },
      ],
    },
  ],
  ["a zero amount", { amount: "0" }],
  ["a negative amount", { amount: "-1" }],
  ["pool shares", { asset: "liquidity_pool_shares" as const }],
])("%s gives VALIDATION_ERROR before signing", async (_name, changes) => {
  await expect(
    createClaimableBalance(runtime, options(changes as Partial<CreateClaimableBalanceOptions>))
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  expect(sign).not.toHaveBeenCalled()
})

test("a disconnected wallet never signs", async () => {
  runtime.wallet = { ...runtime.wallet, connected: false, address: null }
  await expect(createClaimableBalance(runtime, options())).rejects.toMatchObject({
    code: "WALLET_NOT_CONNECTED",
  })
  expect(sign).not.toHaveBeenCalled()
})

test("a wrong network never signs", async () => {
  runtime.wallet = {
    ...runtime.wallet,
    walletNetwork: "mainnet",
    walletNetworkPassphrase: Networks.PUBLIC,
  }
  await expect(createClaimableBalance(runtime, options())).rejects.toMatchObject({
    code: "WRONG_NETWORK",
  })
  expect(sign).not.toHaveBeenCalled()
})

test("an offline device never signs", async () => {
  ;(onlineManager.isOnline as jest.Mock).mockReturnValue(false)
  await expect(createClaimableBalance(runtime, options())).rejects.toMatchObject({
    code: "NETWORK_ERROR",
  })
  expect(sign).not.toHaveBeenCalled()
})

test("a rejected signature is typed and nothing is submitted", async () => {
  sign.mockRejectedValueOnce(new Error("User declined"))
  await expect(createClaimableBalance(runtime, options())).rejects.toMatchObject({
    code: "WALLET_REQUEST_REJECTED",
  })
  expect(submit).not.toHaveBeenCalled()
  expect(invalidatePrefix).not.toHaveBeenCalled()
})

test("a 504 gives TX_TIMEOUT with the transaction hash", async () => {
  submit.mockRejectedValueOnce({ response: { status: 504 } })
  const error = await createClaimableBalance(runtime, options()).catch(e => e)
  expect(error).toMatchObject({ code: "TX_TIMEOUT" })
  expect(error.hash).toBe(signedTx().hash().toString("hex"))
})

test("honours fee options and the transaction timeout", async () => {
  runtime.transactionTimeout = 120
  await createClaimableBalance(runtime, options({ fee: "12345" }))
  const tx = signedTx()
  expect(String(tx.fee)).toBe("12345")
  const { minTime, maxTime } = tx.timeBounds!
  expect(Number(maxTime) - Math.floor(Date.now() / 1000)).toBeGreaterThan(100)
  expect(Number(minTime)).toBe(0)
})

test("reports each submission phase", async () => {
  const phases: string[] = []
  await createClaimableBalance({ ...runtime, onPhase: p => phases.push(p) }, options())
  expect(phases).toEqual(["building", "signing", "submitting", "confirming"])
})

// #735: a browser or React Native can sign; a server render cannot. The check
// is the action's, so every adapter (React, React Native, Vue, Svelte) gets it.
it("rejects during server rendering with VALIDATION_ERROR before building anything", async () => {
  ;(canSignTransactions as jest.Mock).mockReturnValueOnce(false)
  await expect(createClaimableBalance(runtime, options())).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.stringMatching(/only available in the browser or React Native/),
  })
  expect(getHorizonServer).not.toHaveBeenCalled()
})
