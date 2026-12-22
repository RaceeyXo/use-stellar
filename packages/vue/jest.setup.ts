import { TextDecoder, TextEncoder } from "util"

// Suites that opt into jsdom (`@jest-environment jsdom`) load the SDK's browser
// bundle, which needs TextEncoder at import time. jsdom does not provide it.
if (typeof globalThis.TextEncoder === "undefined") {
  Object.assign(globalThis, { TextEncoder, TextDecoder })
}

// jsdom also has its own Uint8Array, so a Node Buffer fails the SDK's
// `instanceof Uint8Array` checks. Browsers and Node have one realm.
const NodeUint8Array = Object.getPrototypeOf(Buffer.prototype).constructor as Uint8ArrayConstructor
if (globalThis.Uint8Array !== NodeUint8Array) {
  Object.assign(globalThis, { Uint8Array: NodeUint8Array })
}
