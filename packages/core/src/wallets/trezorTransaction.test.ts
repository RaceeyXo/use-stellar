// The real SDK: these tests build and decode genuine transactions.
jest.mock("@stellar/stellar-sdk", () =>
  jest.requireActual("../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js")
)

import path from "path"
import {
  Account,
  Asset,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk"
import { trezorSignParams, toTrezorTransaction } from "./trezorTransaction"

const PATH = "m/44'/148'/0'"
const source = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1))
const issuer = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(2))
const usd = new Asset("USD", issuer.publicKey())
const longAsset = new Asset("LONGASSET12", issuer.publicKey())
const FUTURENET = "Test SDF Future Network ; October 2022"

/**
 * Connect 9's own runtime validator. `stellarSignTransaction` runs this
 * `AssertWeak` before anything reaches the device, so what passes here is what
 * Connect 9 accepts.
 */
function connect9Assert(): (params: unknown) => void {
  const connectDir = path.dirname(require.resolve("@trezor/connect/package.json"))
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { StellarSignTransaction } = require(path.join(connectDir, "lib/types/api/stellar"))
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Assert } = require(require.resolve("@trezor/schema-utils", { paths: [connectDir] }))
  return params => Assert(StellarSignTransaction, params)
}

function build(passphrase: string, add: (builder: TransactionBuilder) => TransactionBuilder) {
  const builder = new TransactionBuilder(new Account(source.publicKey(), "41"), {
    fee: "100",
    networkPassphrase: passphrase,
  })
  return add(builder).setTimeout(300).build()
}

const everyOperation = (builder: TransactionBuilder) =>
  builder
    .addOperation(
      Operation.createAccount({ destination: issuer.publicKey(), startingBalance: "2.5" })
    )
    .addOperation(
      Operation.payment({ destination: issuer.publicKey(), asset: usd, amount: "0.0000001" })
    )
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: "10",
        destination: issuer.publicKey(),
        destAsset: usd,
        destAmount: "3",
        path: [longAsset],
      })
    )
    .addOperation(
      Operation.pathPaymentStrictSend({
        sendAsset: usd,
        sendAmount: "1",
        destination: issuer.publicKey(),
        destAsset: Asset.native(),
        destMin: "0.9",
        path: [],
      })
    )
    .addOperation(
      Operation.manageSellOffer({
        selling: usd,
        buying: Asset.native(),
        amount: "5",
        price: { n: 3, d: 7 },
      })
    )
    .addOperation(
      Operation.manageBuyOffer({
        selling: Asset.native(),
        buying: usd,
        buyAmount: "4",
        price: "2.5",
        offerId: "12",
      })
    )
    .addOperation(
      Operation.createPassiveSellOffer({
        selling: usd,
        buying: longAsset,
        amount: "1",
        price: { n: 1, d: 3 },
      })
    )
    .addOperation(
      Operation.setOptions({
        homeDomain: "example.com",
        setFlags: 1,
        signer: { ed25519PublicKey: issuer.publicKey(), weight: 2 },
      })
    )
    .addOperation(
      Operation.setOptions({ signer: { sha256Hash: new Uint8Array(32).fill(7), weight: 1 } })
    )
    .addOperation(Operation.changeTrust({ asset: usd, limit: "1000" }))
    .addOperation(
      Operation.allowTrust({ trustor: issuer.publicKey(), assetCode: "USD", authorize: 1 })
    )
    .addOperation(Operation.manageData({ name: "config", value: "on" }))
    .addOperation(Operation.bumpSequence({ bumpTo: "99" }))
    .addOperation(Operation.accountMerge({ destination: issuer.publicKey() }))
    .addMemo(Memo.text("invoice 42"))

describe("trezorSignParams (#744)", () => {
  it("sends XDR to Connect 10 on testnet and the public network", () => {
    const tx = build(Networks.TESTNET, b => b.addOperation(Operation.bumpSequence({ bumpTo: "1" })))
    expect(trezorSignParams(PATH, tx.toXdr(), Networks.TESTNET, 10)).toEqual({
      path: PATH,
      xdrBase64: tx.toXdr(),
      testnet: true,
    })
    const pub = build(Networks.PUBLIC, b => b.addOperation(Operation.bumpSequence({ bumpTo: "1" })))
    expect(trezorSignParams(PATH, pub.toXdr(), Networks.PUBLIC, 10)).toMatchObject({
      testnet: false,
    })
  })

  it("builds a transaction Connect 9's own validator accepts, for every operation the firmware signs", () => {
    const tx = build(Networks.TESTNET, everyOperation)
    const params = trezorSignParams(PATH, tx.toXdr(), Networks.TESTNET, 9)
    expect(() => connect9Assert()(params)).not.toThrow()
    expect(params).toMatchObject({ path: PATH, networkPassphrase: Networks.TESTNET })
  })

  it("uses the parsed form on Connect 10 for networks the XDR form cannot name", () => {
    const tx = build(FUTURENET, b =>
      b.addOperation(
        Operation.allowTrust({ trustor: issuer.publicKey(), assetCode: "USD", authorize: 2 })
      )
    )
    const params = trezorSignParams(PATH, tx.toXdr(), FUTURENET, 10) as {
      transaction: ReturnType<typeof toTrezorTransaction>
    }
    expect(params).toMatchObject({ networkPassphrase: FUTURENET })
    // Connect 10 takes the authorization level as a number, maintain-liabilities included.
    expect(params.transaction.operations[0]).toMatchObject({ type: "allowTrust", authorize: 2 })
  })

  it("refuses a maintain-liabilities allowTrust on Connect 9, which has no such level", () => {
    const tx = build(Networks.TESTNET, b =>
      b.addOperation(
        Operation.allowTrust({ trustor: issuer.publicKey(), assetCode: "USD", authorize: 2 })
      )
    )
    expect(() => trezorSignParams(PATH, tx.toXdr(), Networks.TESTNET, 9)).toThrow(/Connect 10 can/)
  })

  it("converts amounts to stroops, keeps exact prices, and decodes byte fields", () => {
    const { transaction } = trezorSignParams(
      PATH,
      build(Networks.TESTNET, everyOperation).toXdr(),
      Networks.TESTNET,
      9
    ) as { transaction: ReturnType<typeof toTrezorTransaction> }

    const [create, payment, strictReceive, , sell, buy, , setOptions, hashSigner, , allow, data] =
      transaction.operations
    expect(create).toMatchObject({ startingBalance: "25000000" })
    expect(payment).toMatchObject({
      amount: "1",
      asset: { type: 1, code: "USD", issuer: issuer.publicKey() },
    })
    expect(strictReceive).toMatchObject({
      sendAsset: { type: 0 },
      sendMax: "100000000",
      path: [{ type: 2, code: "LONGASSET12" }],
    })
    expect(sell).toMatchObject({ price: { n: 3, d: 7 }, amount: "50000000", offerId: "0" })
    expect(buy).toMatchObject({ amount: "40000000", price: { n: 5, d: 2 }, offerId: "12" })
    expect(buy).not.toHaveProperty("buyAmount")
    expect(setOptions).toMatchObject({
      homeDomain: "example.com",
      setFlags: 1,
      signer: { type: 0, key: Buffer.from(issuer.rawPublicKey()).toString("hex"), weight: 2 },
    })
    expect(hashSigner).toMatchObject({ signer: { type: 2, key: "07".repeat(32) } })
    expect(allow).toMatchObject({ authorize: true, assetCode: "USD", assetType: 1 })
    expect(data).toMatchObject({ name: "config", value: Buffer.from("on").toString("hex") })
    expect(transaction).toMatchObject({
      source: source.publicKey(),
      fee: 1400,
      sequence: "42",
      memo: { type: 1, text: "invoice 42" },
    })
  })

  it.each([
    ["an id memo", Memo.id("123"), { type: 2, id: "123" }],
    ["a hash memo", Memo.hash("ab".repeat(32)), { type: 3, hash: "ab".repeat(32) }],
    ["a return memo", Memo.return("cd".repeat(32)), { type: 4, hash: "cd".repeat(32) }],
  ])("carries %s", (_name, memo, expected) => {
    const tx = build(Networks.TESTNET, b =>
      b.addOperation(Operation.bumpSequence({ bumpTo: "1" })).addMemo(memo)
    )
    expect(toTrezorTransaction(tx).memo).toEqual(expected)
  })

  it("refuses what Connect 9's parsed form cannot carry, before the device is asked", () => {
    const clawback = build(Networks.TESTNET, b =>
      b.addOperation(Operation.clawback({ asset: usd, from: issuer.publicKey(), amount: "1" }))
    )
    expect(() => trezorSignParams(PATH, clawback.toXdr(), Networks.TESTNET, 9)).toThrow(
      expect.objectContaining({
        code: "wallet_sign_failed",
        message: expect.stringContaining("clawback"),
      })
    )

    const inner = build(Networks.TESTNET, b =>
      b.addOperation(Operation.bumpSequence({ bumpTo: "1" }))
    )
    const feeBump = TransactionBuilder.buildFeeBumpTransaction(
      source,
      "200",
      inner,
      Networks.TESTNET
    )
    expect(() => trezorSignParams(PATH, feeBump.toXdr(), Networks.TESTNET, 9)).toThrow(/fee-bump/)
  })
})
