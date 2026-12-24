/**
 * jsdom swaps in its own `Uint8Array` global, but Node's `TextEncoder` still
 * returns Node's. @stellar/stellar-sdk 17 encodes asset codes with
 * `TextEncoder` and then checks `instanceof Uint8Array`, so under jsdom an
 * asset code fails that check (#739). A browser has one realm, so this only
 * re-wraps the encoder's output in the global `Uint8Array` for the tests.
 */
const NodeTextEncoder = globalThis.TextEncoder

class RealmTextEncoder extends NodeTextEncoder {
  encode(input?: string): Uint8Array<ArrayBuffer> {
    const bytes = super.encode(input)
    return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  }
}

globalThis.TextEncoder = RealmTextEncoder
