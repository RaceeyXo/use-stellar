/**
 * Runtime capability checks for the Stellar SDK on React Native.
 *
 * Call this in your provider or app startup (development only) to get
 * actionable errors instead of cryptic failures deep in XDR encoding.
 */

export interface RuntimeCheckResult {
  passed: boolean
  missing: MissingPolyfill[]
}

export interface MissingPolyfill {
  global: string
  description: string
  fix: string
}

function hasWorkingUrl(): boolean {
  try {
    return new URL("https://example.org/path?key=value").searchParams.get("key") === "value"
  } catch {
    return false
  }
}

/**
 * Check all globals required by @stellar/stellar-sdk on Hermes.
 * Returns list of missing polyfills with actionable fix instructions.
 */
export function checkStellarRuntime(): RuntimeCheckResult {
  const missing: MissingPolyfill[] = []

  // Check Buffer

  if (typeof global.Buffer === "undefined") {
    missing.push({
      global: "Buffer",
      description: "Required by WalletConnect for session encryption and encoding",
      fix: "Add `npm install buffer` and import `@use-stellar/react-native/polyfills` at the top of your app entry point.",
    })
  }

  // Check crypto.getRandomValues

  if (
    typeof global.crypto === "undefined" ||
    typeof global.crypto.getRandomValues === "undefined"
  ) {
    missing.push({
      global: "crypto.getRandomValues",
      description:
        "Required for cryptographically secure random number generation (keypairs, transaction hashing)",
      fix: "Add `npm install react-native-get-random-values` and import `@use-stellar/react-native/polyfills` at the top of your app entry point.",
    })
  }

  // Check URL. React Native ships a `URL` global whose accessors throw
  // "not implemented", so test that it works rather than that it exists.

  if (!hasWorkingUrl()) {
    missing.push({
      global: "URL",
      description: "Required for Horizon API URL construction",
      fix: "Add `npm install react-native-url-polyfill` and import `@use-stellar/react-native/polyfills` at the top of your app entry point.",
    })
  }

  // Check TextEncoder / TextDecoder

  if (typeof global.TextEncoder === "undefined" || typeof global.TextDecoder === "undefined") {
    missing.push({
      global: typeof global.TextEncoder === "undefined" ? "TextEncoder" : "TextDecoder",
      description: "Required for string encoding in XDR operations",
      fix: "Add `npm install text-encoding` and import `@use-stellar/react-native/polyfills` at the top of your app entry point.",
    })
  }

  if (typeof global.EventSource === "undefined") {
    missing.push({
      global: "EventSource",
      description: "Required for live Horizon payment streams",
      fix: "Add `npm install react-native-sse` and import `@use-stellar/react-native/polyfills` before use-stellar.",
    })
  }

  return {
    passed: missing.length === 0,
    missing,
  }
}

/**
 * Assert all required Stellar SDK globals are present.
 * Throws an actionable error in development if any are missing.
 * No-op in production to avoid performance overhead.
 *
 * Call this in your StellarProvider or app startup.
 */
export function assertStellarRuntime(): void {
  if (process.env.NODE_ENV === "production") return

  const result = checkStellarRuntime()

  if (result.passed) return

  const missingList = result.missing
    .map(m => `\n  ❌ ${m.global}\n     ${m.description}\n     Fix: ${m.fix}`)
    .join("")

  throw new Error(
    `[use-stellar] Missing required polyfills for Stellar SDK on React Native:${missingList}\n\n` +
      `Quick fix: Add this import to the TOP of your app entry point (before any other imports):\n` +
      `import '@use-stellar/react-native/polyfills'\n\n` +
      `See: https://github.com/RaceeyXo/use-stellar/tree/main/packages/react-native#polyfills`
  )
}
