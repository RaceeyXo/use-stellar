import { TextDecoder, TextEncoder } from "util"

// jsdom has no TextEncoder/TextDecoder. The Stellar SDK's signing code
// (@noble/curves) needs them at import time; browsers and Node provide them.
if (typeof globalThis.TextEncoder === "undefined") {
  Object.assign(globalThis, { TextEncoder, TextDecoder })
}

// jsdom brings its own Uint8Array, so a Node Buffer fails noble's
// `instanceof Uint8Array` check and Keypair.random() throws. Real browsers and
// Node have one realm; use Node's typed array here to match them.
const NodeUint8Array = Object.getPrototypeOf(Buffer.prototype).constructor as Uint8ArrayConstructor
if (globalThis.Uint8Array !== NodeUint8Array) {
  Object.assign(globalThis, { Uint8Array: NodeUint8Array })
}

import { registerWalletAdapter } from "./src/wallets/registry"
import { freighterAdapter } from "./src/wallets/freighterAdapter"
import { albedoAdapter } from "./src/wallets/albedoAdapter"
import { rabetAdapter } from "./src/wallets/rabetAdapter"

// Mirrors what the web entry (`src/index.ts`) registers, for tests that import
// hooks and the registry directly rather than through that entry.

registerWalletAdapter(freighterAdapter)
registerWalletAdapter(albedoAdapter)
registerWalletAdapter(rabetAdapter)
