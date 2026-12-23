/**
 * SEP-53 message signing, verified without a wallet or a network call, so it
 * runs the same in a browser, React Native and on a server.
 *
 * https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0053.md
 */
import { Keypair, StrKey, hash } from "@stellar/stellar-sdk"
import type { SignedMessage } from "../types"

/** The prefix SEP-53 puts before a message before hashing it. */
export const SEP53_MESSAGE_PREFIX = "Stellar Signed Message:\n"

/**
 * The 32 bytes a SEP-53 signature covers: the SHA-256 of the prefix followed
 * by the UTF-8 message.
 */
export function messageHash(message: string): Uint8Array {
  return Uint8Array.from(hash(utf8Bytes(SEP53_MESSAGE_PREFIX + message) as Buffer))
}

/**
 * Checks a SEP-53 signature: `true` only when `signature` (base64, as
 * `useSignMessage` returns it) is `address`'s signature over `message`.
 * Never throws: a malformed address or signature is `false`.
 *
 * A valid signature proves who signed, not when or for whom. Put a nonce you
 * issued and your domain in the message, and check both, so a signature
 * cannot be replayed.
 *
 * @example
 * const ok = verifyMessage({ message, address, signature })
 */
export function verifyMessage({ message, address, signature }: SignedMessage): boolean {
  try {
    if (typeof message !== "string" || !StrKey.isValidEd25519PublicKey(address)) return false
    const bytes = base64ToBytes(signature)
    if (!bytes || bytes.length !== 64) return false
    return Keypair.fromPublicKey(address).verify(messageHash(message) as Buffer, bytes as Buffer)
  } catch {
    return false
  }
}

// ── Encoding helpers (no Buffer or TextEncoder, so they work in every runtime) ──

function utf8Bytes(text: string): Uint8Array {
  const bytes: number[] = []
  for (const char of text) {
    const code = char.codePointAt(0) as number
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63))
    else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63))
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 63),
        0x80 | ((code >> 6) & 63),
        0x80 | (code & 63)
      )
    }
  }
  return Uint8Array.from(bytes)
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

function base64ToBytes(text: string): Uint8Array | null {
  if (typeof text !== "string") return null
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) return null
  const bytes: number[] = []
  let buffer = 0
  let bits = 0
  for (const char of text.replace(/=+$/, "")) {
    buffer = (buffer << 6) | BASE64.indexOf(char)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
    }
  }
  return Uint8Array.from(bytes)
}
