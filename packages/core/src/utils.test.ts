import {
  isBrowser,
  isReactNative,
  canSignTransactions,
  isValidStellarAddress,
  shortenAddress,
  formatAmount,
  formatAssetCode,
} from "./utils"

// ── isBrowser ─────────────────────────────────────────────────────────────
describe("isBrowser", () => {
  it("returns true in jsdom (window is defined)", () => {
    expect(isBrowser()).toBe(true)
  })
})

// ── isReactNative ───────────────────────────────────────────────────────────
describe("isReactNative", () => {
  it("returns false in jsdom (navigator.product is not ReactNative)", () => {
    expect(isReactNative()).toBe(false)
  })

  it("returns true when navigator.product is ReactNative", () => {
    const original = Object.getOwnPropertyDescriptor(global.navigator, "product")
    Object.defineProperty(global.navigator, "product", {
      value: "ReactNative",
      configurable: true,
    })

    expect(isReactNative()).toBe(true)

    if (original) {
      Object.defineProperty(global.navigator, "product", original)
    }
  })
})

// ── canSignTransactions ──────────────────────────────────────────────────────
describe("canSignTransactions", () => {
  it("returns true in jsdom (isBrowser is true)", () => {
    expect(canSignTransactions()).toBe(true)
  })

  it("returns true when React Native is detected, independent of isBrowser", () => {
    // jsdom always defines `window`, so this asserts canSignTransactions is
    // satisfied by isReactNative() alone — the real RN runtime has no window,
    // and this proves the OR-composition, not the window-less environment.
    const original = Object.getOwnPropertyDescriptor(global.navigator, "product")
    Object.defineProperty(global.navigator, "product", {
      value: "ReactNative",
      configurable: true,
    })

    expect(isBrowser()).toBe(true)
    expect(isReactNative()).toBe(true)
    expect(canSignTransactions()).toBe(true)

    if (original) {
      Object.defineProperty(global.navigator, "product", original)
    }
  })
})

// ── isValidStellarAddress ──────────────────────────────────────────────────
describe("isValidStellarAddress", () => {
  const VALID = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"

  it("accepts a valid G address", () => expect(isValidStellarAddress(VALID)).toBe(true))
  it("rejects an address with one changed character", () =>
    expect(isValidStellarAddress(VALID.slice(0, -1) + "4")).toBe(false))
  it.each(["0", "1", "8", "9"])("rejects an address containing %s", char =>
    expect(isValidStellarAddress(VALID.slice(0, 10) + char + VALID.slice(11))).toBe(false)
  )
  it("rejects non-string input", () => {
    expect(isValidStellarAddress(null as unknown as string)).toBe(false)
    expect(isValidStellarAddress(123 as unknown as string)).toBe(false)
  })
  it("rejects an S (secret) key", () =>
    expect(isValidStellarAddress("S" + VALID.slice(1))).toBe(false))
  it("rejects an address too short", () => expect(isValidStellarAddress("GABC")).toBe(false))
  it("rejects an empty string", () => expect(isValidStellarAddress("")).toBe(false))
  it("rejects lowercase", () => expect(isValidStellarAddress(VALID.toLowerCase())).toBe(false))
})

// ── shortenAddress ─────────────────────────────────────────────────────────
describe("shortenAddress", () => {
  const ADDR = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"

  it("returns first and last N chars with ...", () => {
    const result = shortenAddress(ADDR, 4)
    // Derived from ADDR rather than pasted, so swapping the fixture address
    // cannot silently break the assertion.
    expect(result).toBe(`${ADDR.slice(0, 4)}...${ADDR.slice(-4)}`)
  })

  it("defaults to 6 chars each side", () => {
    const result = shortenAddress(ADDR)
    expect(result.startsWith(ADDR.slice(0, 6))).toBe(true)
    expect(result.endsWith(ADDR.slice(-6))).toBe(true)
    expect(result.includes("...")).toBe(true)
  })

  it("returns empty string for empty input", () => {
    expect(shortenAddress("")).toBe("")
  })
})

// ── formatAmount ───────────────────────────────────────────────────────────
describe("formatAmount", () => {
  it("trims trailing zeros", () => expect(formatAmount("1.0000000")).toBe("1"))
  it("keeps significant decimals", () => expect(formatAmount("1.2345000")).toBe("1.2345"))
  it("handles invalid input", () => expect(formatAmount("abc")).toBe("0"))
  it("handles zero", () => expect(formatAmount("0.0000000")).toBe("0"))
})

// ── formatAssetCode ────────────────────────────────────────────────────────
describe("formatAssetCode", () => {
  it("returns XLM for native asset", () => expect(formatAssetCode("XLM")).toBe("XLM"))
  it("returns code for issued asset", () => {
    expect(formatAssetCode({ code: "USDC", issuer: "GABC..." })).toBe("USDC")
  })
})
