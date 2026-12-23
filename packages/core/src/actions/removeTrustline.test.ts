import { Account, Networks, TransactionBuilder } from "@stellar/stellar-sdk"
import { removeTrustline, isPreflightError, type RemoveTrustlineRuntime } from "./removeTrustline"
import { getHorizonServer } from "../utils"
import { getWalletAdapter } from "../wallets"
import { onlineManager } from "../runtime/onlineManager"
import { NETWORK_CONFIGS, type RemoveTrustlineOptions } from "../types"
import { accountKey } from "../cache/keys"

jest.mock("../utils", () => ({ ...jest.requireActual("../utils"), getHorizonServer: jest.fn() }))
jest.mock("../wallets", () => ({ getWalletAdapter: jest.fn() }))

const source = "GB65ETJ2LKSZSZGI5U7P2HU55VRTWHBIPRRJUF5VJPOJERCKIOTBHTQD"
const issuer = "GA6IZM67VLAPHPCWJPACPRDZQESBEMY3YBNZ6DFT7E42V2NK64QZBUVF"
const options: RemoveTrustlineOptions = { asset: { code: "TEST", issuer } }

const line = (overrides: Record<string, string> = {}) => ({
  asset_type: "credit_alphanum4",
  asset_code: "TEST",
  asset_issuer: issuer,
  balance: "0.0000000",
  limit: "1000.0000000",
  buying_liabilities: "0.0000000",
  selling_liabilities: "0.0000000",
  ...overrides,
})

const sign = jest.fn(async (xdr: string) => xdr)
const submit = jest.fn()
const invalidate = jest.fn()
let balances: unknown[]
let runtime: RemoveTrustlineRuntime

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(onlineManager, "isOnline").mockReturnValue(true)
  balances = [{ asset_type: "native", balance: "100.0000000" }, line()]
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
    queryStore: { invalidate },
  }
  ;(getWalletAdapter as jest.Mock).mockReturnValue({ signTransaction: sign })
  ;(getHorizonServer as jest.Mock).mockReturnValue({
    loadAccount: async () => Object.assign(new Account(source, "123"), { balances }),
    fetchBaseFee: async () => 100,
    submitTransaction: submit,
  })
  submit.mockResolvedValue({ hash: "removed", successful: true })
})
afterEach(() => jest.restoreAllMocks())

test("an empty trustline is removed with a zero limit and the account is refreshed", async () => {
  await expect(removeTrustline(runtime, options)).resolves.toEqual({
    hash: "removed",
    status: "success",
  })
  const tx = TransactionBuilder.fromXDR(sign.mock.calls[0][0], Networks.TESTNET)
  expect(tx.operations[0]).toMatchObject({ type: "changeTrust", limit: "0.0000000" })
  expect(sign).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({ network: "testnet", networkPassphrase: Networks.TESTNET })
  )
  expect(invalidate).toHaveBeenCalledWith(
    accountKey(runtime.networkConfig.horizonUrl, "testnet", source)
  )
})

test.each([
  ["a non-zero balance", { balance: "5.0000000" }, /still holds 5\.0000000 TEST/],
  ["open selling commitments", { selling_liabilities: "2.0000000" }, /offers selling it/],
  ["open buying commitments", { buying_liabilities: "3.0000000" }, /offers are buying/],
])("%s is refused before signing", async (_label, overrides, message) => {
  balances = [line(overrides)]
  await expect(removeTrustline(runtime, options)).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.stringMatching(message),
  })
  expect(sign).not.toHaveBeenCalled()
  expect(submit).not.toHaveBeenCalled()
})

test("a missing trustline returns NO_TRUSTLINE without opening the wallet", async () => {
  balances = [{ asset_type: "native", balance: "100.0000000" }]
  await expect(removeTrustline(runtime, options)).rejects.toMatchObject({ code: "NO_TRUSTLINE" })
  expect(getWalletAdapter).not.toHaveBeenCalled()
  expect(sign).not.toHaveBeenCalled()
})

test("a wrong network is refused before the account is read", async () => {
  runtime.wallet = { ...runtime.wallet, walletNetwork: "futurenet" }
  const err = await removeTrustline(runtime, options).catch(e => e)
  expect(err).toMatchObject({ code: "WRONG_NETWORK" })
  expect(isPreflightError(err)).toBe(true)
  expect(sign).not.toHaveBeenCalled()
})

test("an offline device is refused before the account is read", async () => {
  ;(onlineManager.isOnline as jest.Mock).mockReturnValue(false)
  const loadAccount = jest.fn()
  ;(getHorizonServer as jest.Mock).mockReturnValue({ loadAccount })
  await expect(removeTrustline(runtime, options)).rejects.toMatchObject({ code: "NETWORK_ERROR" })
  expect(loadAccount).not.toHaveBeenCalled()
  expect(sign).not.toHaveBeenCalled()
})

test("a rejected signature is typed and nothing is submitted", async () => {
  sign.mockRejectedValueOnce(new Error("User declined"))
  await expect(removeTrustline(runtime, options)).rejects.toMatchObject({
    code: "WALLET_REQUEST_REJECTED",
  })
  expect(submit).not.toHaveBeenCalled()
  expect(invalidate).not.toHaveBeenCalled()
})

test("a 504 exposes the transaction hash", async () => {
  submit.mockRejectedValueOnce({ response: { status: 504 } })
  await expect(removeTrustline(runtime, options)).rejects.toMatchObject({
    code: "TX_TIMEOUT",
    hash: expect.stringMatching(/^[a-f0-9]{64}$/),
  })
  expect(invalidate).not.toHaveBeenCalled()
})

test.each([
  ["a non-zero balance", { balance: "5.0000000" }, /5\.0000000 TEST/],
  ["open selling liabilities", { selling_liabilities: "2.0000000" }, /selling/],
  ["open buying liabilities", { buying_liabilities: "3.0000000" }, /buying/],
])("%s is refused before signing", async (_label, overrides, message) => {
  balances = [{ asset_type: "native", balance: "100.0000000" }, line(overrides)]
  await expect(removeTrustline(runtime, options)).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.stringMatching(message),
  })
  expect(sign).not.toHaveBeenCalled()
  expect(submit).not.toHaveBeenCalled()
})

test("XLM is refused", async () => {
  await expect(
    // @ts-expect-error - testing invalid input
    removeTrustline(runtime, { asset: "XLM" })
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
})

test("reports building, signing, submitting, confirming in order", async () => {
  const phases: string[] = []
  await removeTrustline({ ...runtime, onPhase: phase => phases.push(phase) }, options)
  expect(phases).toEqual(["building", "signing", "submitting", "confirming"])
})
