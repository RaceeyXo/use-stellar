import type { Keypair as SdkKeypair } from "@stellar/stellar-sdk"
import { messageHash, SEP53_MESSAGE_PREFIX, verifyMessage } from "./verifyMessage"

// The real SDK, by file path: "@stellar/stellar-sdk" maps to the hand mock,
// which has no `hash`.
jest.mock("@stellar/stellar-sdk", () =>
  jest.requireActual("../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js")
)

const { Keypair, hash } = jest.requireActual(
  "../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js"
) as { Keypair: typeof SdkKeypair; hash: (data: Buffer) => Buffer }

// Fixed throwaway testnet seeds, so the tests are deterministic.
const signer = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 3))
const other = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 4))
const address = signer.publicKey()
const message = "example.com wants you to sign in.\nNonce: 1b7e2c"

function sign(text: string, keypair = signer): string {
  return Buffer.from(keypair.sign(Buffer.from(messageHash(text)))).toString("base64")
}

describe("messageHash", () => {
  it("hashes the SEP-53 prefix followed by the UTF-8 message", () => {
    const text = "héllo ✓ 🚀"
    const expected = hash(Buffer.from(SEP53_MESSAGE_PREFIX + text, "utf8"))
    expect(Buffer.from(messageHash(text)).equals(expected)).toBe(true)
  })
})

describe("verifyMessage", () => {
  it("accepts a signature over the message by the address", () => {
    expect(verifyMessage({ message, address, signature: sign(message) })).toBe(true)
  })

  it("rejects a changed message", () => {
    expect(verifyMessage({ message: `${message}!`, address, signature: sign(message) })).toBe(false)
  })

  it("rejects another address", () => {
    expect(verifyMessage({ message, address: other.publicKey(), signature: sign(message) })).toBe(
      false
    )
  })

  it("rejects a changed signature", () => {
    const bytes = Buffer.from(sign(message), "base64")
    bytes[0] ^= 1
    expect(verifyMessage({ message, address, signature: bytes.toString("base64") })).toBe(false)
    expect(verifyMessage({ message, address, signature: sign(message, other) })).toBe(false)
  })

  it("rejects a signature over the message without the SEP-53 prefix", () => {
    const raw = Buffer.from(signer.sign(Buffer.from(message, "utf8"))).toString("base64")
    expect(verifyMessage({ message, address, signature: raw })).toBe(false)
  })

  it("returns false, never throws, on malformed input", () => {
    const hex = Buffer.from(sign(message), "base64").toString("hex")
    expect(verifyMessage({ message, address: "GABC", signature: sign(message) })).toBe(false)
    expect(verifyMessage({ message, address, signature: "not base64!" })).toBe(false)
    expect(verifyMessage({ message, address, signature: "c2lnbmVk" })).toBe(false)
    expect(verifyMessage({ message, address, signature: hex })).toBe(false)
  })
})
