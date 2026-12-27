import { Account, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk"
import { TESTNET_ADDRESS_A, TESTNET_ADDRESS_B } from "../__mocks__/@stellar/stellar-sdk"
import { StellarError } from "../errors"
import {
  type ParsedPaymentUri,
  createPaymentUri,
  createTransactionUri,
  parseStellarUri,
  signStellarUri,
  verifyStellarUriOrigin,
  verifyStellarUriSignature,
} from "./sep7"

const ISSUER = TESTNET_ADDRESS_B
const HASH = "a".repeat(62) + "0f"

function txXdr(): string {
  return new TransactionBuilder(new Account(TESTNET_ADDRESS_A, "1"), {
    fee: "100",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.bumpSequence({ bumpTo: "5" }))
    .setTimeout(30)
    .build()
    .toXdr()
}

function expectInvalid(fn: () => unknown): void {
  let caught: unknown
  try {
    fn()
  } catch (error) {
    caught = error
  }
  expect(caught).toBeInstanceOf(StellarError)
  expect((caught as StellarError).code).toBe("VALIDATION_ERROR")
}

describe("createPaymentUri / parseStellarUri", () => {
  it("round-trips every field, including special characters in the message", () => {
    const message = "Order #42 / thank you & enjoy: 50% off + free café ☕?="
    const uri = createPaymentUri({
      destination: TESTNET_ADDRESS_A,
      amount: "12.5",
      assetCode: "USDC",
      assetIssuer: ISSUER,
      memo: { type: "text", value: "inv 42 + tip" },
      message,
      networkPassphrase: Networks.TESTNET,
      callback: "https://shop.example.com/pay?order=42&x=1",
      originDomain: "shop.example.com",
    })

    expect(uri.startsWith("web+stellar:pay?destination=")).toBe(true)
    // Spaces and "+" are percent-encoded, so every decoder reads them the same way.
    expect(uri).not.toMatch(/[ ]|\+(?!stellar)/)
    expect(parseStellarUri(uri)).toEqual({
      operation: "pay",
      destination: TESTNET_ADDRESS_A,
      amount: "12.5",
      assetCode: "USDC",
      assetIssuer: ISSUER,
      memo: { type: "text", value: "inv 42 + tip" },
      message,
      networkPassphrase: Networks.TESTNET,
      callback: "https://shop.example.com/pay?order=42&x=1",
      originDomain: "shop.example.com",
      originVerified: false,
    })
  })

  it("uses SEP-7 memo types and base64 for hash memos", () => {
    const uri = createPaymentUri({
      destination: TESTNET_ADDRESS_A,
      memo: { type: "hash", value: HASH },
    })
    const params = new URLSearchParams(uri.split("?")[1])
    expect(params.get("memo_type")).toBe("MEMO_HASH")
    expect(params.get("memo")).toMatch(/^[A-Za-z0-9+/]{43}=$/)
    expect(parseStellarUri(uri)).toMatchObject({ memo: { type: "hash", value: HASH } })

    for (const memo of [
      { type: "id", value: "18446744073709551615" },
      { type: "return", value: HASH },
    ] as const) {
      const parsed = parseStellarUri(createPaymentUri({ destination: TESTNET_ADDRESS_A, memo }))
      expect((parsed as ParsedPaymentUri).memo).toEqual(memo)
    }
  })

  it("reads links from other wallets: MEMO_TEXT default and '+' as a space", () => {
    const parsed = parseStellarUri(
      `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&memo=hello+world&msg=pay+me&unknown=1`
    )
    expect(parsed).toMatchObject({
      memo: { type: "text", value: "hello world" },
      message: "pay me",
    })
    expect(parsed).not.toHaveProperty("unknown")
  })

  it("accepts a muxed destination and an XLM payment without asset fields", () => {
    const muxed = "MA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAACJUQ"
    const parsed = parseStellarUri(createPaymentUri({ destination: muxed })) as ParsedPaymentUri
    expect(parsed.destination).toBe(muxed)
  })

  it.each([
    ["a bad destination", { destination: "GABC" }],
    ["a zero amount", { destination: TESTNET_ADDRESS_A, amount: "0" }],
    ["a negative amount", { destination: TESTNET_ADDRESS_A, amount: "-1" }],
    ["eight decimals", { destination: TESTNET_ADDRESS_A, amount: "1.00000001" }],
    ["an amount above int64", { destination: TESTNET_ADDRESS_A, amount: "922337203685.4775808" }],
    ["a code without issuer", { destination: TESTNET_ADDRESS_A, assetCode: "USDC" }],
    ["a bad code", { destination: TESTNET_ADDRESS_A, assetCode: "US-DC", assetIssuer: ISSUER }],
    [
      "a 29-byte text memo",
      { destination: TESTNET_ADDRESS_A, memo: { type: "text", value: "é".repeat(14) + "x" } },
    ],
    [
      "an id memo above uint64",
      { destination: TESTNET_ADDRESS_A, memo: { type: "id", value: "18446744073709551616" } },
    ],
    ["a short hash memo", { destination: TESTNET_ADDRESS_A, memo: { type: "hash", value: "ab" } }],
    ["a long message", { destination: TESTNET_ADDRESS_A, message: "x".repeat(301) }],
    ["an http callback", { destination: TESTNET_ADDRESS_A, callback: "http://evil.example" }],
    ["a javascript callback", { destination: TESTNET_ADDRESS_A, callback: "javascript:alert(1)" }],
    ["a domain with a port", { destination: TESTNET_ADDRESS_A, originDomain: "a.example:443" }],
    ["a bare host", { destination: TESTNET_ADDRESS_A, originDomain: "localhost" }],
  ])("rejects %s with VALIDATION_ERROR", (_name, options) => {
    expectInvalid(() => createPaymentUri(options as Parameters<typeof createPaymentUri>[0]))
  })

  it.each([
    ["another scheme", `https://pay?destination=${TESTNET_ADDRESS_A}`],
    ["no query", "web+stellar:pay"],
    ["an unknown operation", `web+stellar:sign?destination=${TESTNET_ADDRESS_A}`],
    ["no destination", "web+stellar:pay?amount=1"],
    [
      "a duplicated destination",
      `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&destination=${ISSUER}`,
    ],
    [
      "a duplicated amount",
      `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&amount=1&amount=1000`,
    ],
    [
      "memo_type without memo",
      `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&memo_type=MEMO_ID`,
    ],
    [
      "an unknown memo type",
      `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&memo=1&memo_type=id`,
    ],
    [
      "a hex hash memo",
      `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&memo=${HASH}&memo_type=MEMO_HASH`,
    ],
    [
      "a callback without url:",
      `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&callback=https://x.example`,
    ],
    [
      "a signature without origin",
      `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&signature=abc`,
    ],
    [
      "a script in the domain",
      `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&origin_domain=%3Cscript%3E.com`,
    ],
    ["broken percent-encoding", `web+stellar:pay?destination=${TESTNET_ADDRESS_A}&msg=%E0%A4%A`],
  ])("parse rejects %s with VALIDATION_ERROR", (_name, uri) => {
    expectInvalid(() => parseStellarUri(uri))
  })
})

describe("createTransactionUri", () => {
  it("round-trips a transaction, keeping '+' and '/' in the XDR", () => {
    const xdr = txXdr()
    const uri = createTransactionUri({
      xdr,
      pubkey: TESTNET_ADDRESS_A,
      replace: "sourceAccount:X;X:account to pay from",
      networkPassphrase: Networks.TESTNET,
      message: "Sign to continue",
    })
    expect(parseStellarUri(uri)).toEqual({
      operation: "tx",
      xdr,
      pubkey: TESTNET_ADDRESS_A,
      replace: "sourceAccount:X;X:account to pay from",
      networkPassphrase: Networks.TESTNET,
      message: "Sign to continue",
      originVerified: false,
    })
    // Another encoder might leave base64's "+" raw; it must still decode.
    const raw = `web+stellar:tx?xdr=${xdr}`
    expect((parseStellarUri(raw) as { xdr: string }).xdr).toBe(xdr)
  })

  it("rejects data that is not a transaction envelope", () => {
    expectInvalid(() => createTransactionUri({ xdr: "AAAA" }))
    expectInvalid(() => createTransactionUri({ xdr: "not base64!" }))
    expectInvalid(() => parseStellarUri("web+stellar:tx?xdr="))
    expectInvalid(() => createTransactionUri({ xdr: txXdr(), pubkey: "GABC" }))
  })
})

describe("origin signatures", () => {
  // The real SDK, by file path: "@stellar/stellar-sdk" maps to the hand mock,
  // whose Keypair.random() is not a real keypair. A fixed seed keeps it stable.
  const sdk = jest.requireActual(
    "../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js"
  ) as typeof import("@stellar/stellar-sdk")
  const signer = sdk.Keypair.fromRawEd25519Seed(Buffer.alloc(32, 7))
  const unsigned = createPaymentUri({
    destination: TESTNET_ADDRESS_A,
    amount: "10",
    message: "Invoice 7",
    originDomain: "shop.example.com",
  })

  it("signs a link that verifies with the domain key, and parsing never trusts it", () => {
    const signed = signStellarUri(unsigned, signer)
    expect(signed.startsWith(`${unsigned}&signature=`)).toBe(true)
    expect(verifyStellarUriSignature(signed, signer.publicKey())).toBe(true)
    expect(parseStellarUri(signed).originVerified).toBe(false)
  })

  it("matches the SEP-7 signing payload byte for byte", () => {
    const signed = signStellarUri(unsigned, signer)
    const payload = Buffer.concat([
      Buffer.alloc(35),
      Buffer.from([4]),
      Buffer.from(`stellar.sep.7 - URI Scheme${unsigned}`, "utf8"),
    ])
    const expected = Buffer.from(signer.sign(payload)).toString("base64")
    expect(new URLSearchParams(signed.split("?")[1]).get("signature")).toBe(expected)
  })

  it("never verifies a bad, tampered or misplaced signature", () => {
    const signed = signStellarUri(unsigned, signer)
    const other = "GB7BDSZU2Y27LYNLALKKALB52WS2IZWYBDGY6EQBLEED3TJOCVMZRH7H"
    expect(verifyStellarUriSignature(signed, other)).toBe(false)
    expect(
      verifyStellarUriSignature(signed.replace("amount=10", "amount=1000"), signer.publicKey())
    ).toBe(false)
    expect(
      verifyStellarUriSignature(
        signed.replace("shop.example.com", "evil.example.com"),
        signer.publicKey()
      )
    ).toBe(false)
    expect(verifyStellarUriSignature(unsigned, signer.publicKey())).toBe(false)
    expect(verifyStellarUriSignature(`${unsigned}&signature=AAAA`, signer.publicKey())).toBe(false)
    expect(verifyStellarUriSignature("not a link", signer.publicKey())).toBe(false)
    expect(verifyStellarUriSignature(signed, "not a key")).toBe(false)
    // The signature must be the last parameter, so nothing can be appended after it.
    expect(verifyStellarUriSignature(`${signed}&amount=5`, signer.publicKey())).toBe(false)
  })

  it("refuses to sign a link without origin_domain or one already signed", () => {
    expectInvalid(() =>
      signStellarUri(createPaymentUri({ destination: TESTNET_ADDRESS_A }), signer)
    )
    expectInvalid(() => signStellarUri(signStellarUri(unsigned, signer), signer))
  })

  it("verifies the origin against the domain's published key", async () => {
    const signed = signStellarUri(unsigned, signer)
    const resolveSigningKey = jest.fn(async () => signer.publicKey())
    await expect(verifyStellarUriOrigin(signed, { resolveSigningKey })).resolves.toBe(true)
    expect(resolveSigningKey).toHaveBeenCalledWith("shop.example.com")

    await expect(
      verifyStellarUriOrigin(signed, { resolveSigningKey: async () => undefined })
    ).resolves.toBe(false)
    await expect(
      verifyStellarUriOrigin(signed, {
        resolveSigningKey: async () => {
          throw new Error("offline")
        },
      })
    ).resolves.toBe(false)
    await expect(verifyStellarUriOrigin(unsigned, { resolveSigningKey })).resolves.toBe(false)
    await expect(verifyStellarUriOrigin("garbage", { resolveSigningKey })).resolves.toBe(false)
  })
})
