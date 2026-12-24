/**
 * SEP-53 message signing, verified without a wallet or a network call, so it
 * runs the same in a browser, React Native and on a server.
 *
 * https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0053.md
 */
import { Keypair, StrKey, hash } from "@stellar/stellar-sdk"
import type { SignedMessage } from "../types"
import { base64ToBytes, utf8Bytes } from "./bytes"

/** The prefix SEP-53 puts before a message before hashing it. */
export const SEP53_MESSAGE_PREFIX = "Stellar Signed Message:\n"

/**
 * The 32 bytes a SEP-53 signature covers: the SHA-256 of the prefix followed
 * by the UTF-8 message.
 */
export function messageHash(message: string): Uint8Array {
  return Uint8Array.from(hash(utf8Bytes(SEP53_MESSAGE_PREFIX + message)))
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
    return Keypair.fromPublicKey(address).verify(messageHash(message), bytes)
  } catch {
    return false
  }
}
