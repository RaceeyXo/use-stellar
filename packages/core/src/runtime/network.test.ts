import { RPC_PROVIDERS_URL, requireSorobanUrl, resolveNetworkConfig } from "./network"
import { NETWORK_CONFIGS } from "../types"

describe("resolveNetworkConfig", () => {
  it("returns built-in network defaults", () => {
    expect(resolveNetworkConfig("testnet")).toEqual(NETWORK_CONFIGS.testnet)
  })

  it("trims and resolves an override for a built-in network", () => {
    expect(
      resolveNetworkConfig("testnet", {
        horizonUrl: " https://horizon.example ",
        sorobanUrl: " https://rpc.example ",
      })
    ).toEqual({
      ...NETWORK_CONFIGS.testnet,
      horizonUrl: "https://horizon.example",
      sorobanUrl: "https://rpc.example",
    })
  })

  it("requires a passphrase for custom networks", () => {
    expect(() => resolveNetworkConfig("custom", { horizonUrl: "h", sorobanUrl: "s" })).toThrow(
      "networkPassphrase"
    )
  })
})

describe("Soroban RPC URL defaults (#544)", () => {
  it("ships no mainnet RPC default, and keeps Horizon", () => {
    const mainnet = resolveNetworkConfig("mainnet")
    expect(mainnet.sorobanUrl).toBeUndefined()
    expect(mainnet.horizonUrl).toBe("https://horizon.stellar.org")
  })

  it("leaves testnet and futurenet unchanged", () => {
    expect(resolveNetworkConfig("testnet").sorobanUrl).toBe("https://soroban-testnet.stellar.org")
    expect(resolveNetworkConfig("futurenet").sorobanUrl).toBe("https://rpc-futurenet.stellar.org")
  })

  it("returns a configured URL", () => {
    expect(requireSorobanUrl(NETWORK_CONFIGS.testnet)).toBe("https://soroban-testnet.stellar.org")
  })

  it("throws an actionable StellarError when none is configured", () => {
    let error: unknown
    try {
      requireSorobanUrl(resolveNetworkConfig("mainnet"))
    } catch (cause) {
      error = cause
    }
    expect(error).toMatchObject({ code: "VALIDATION_ERROR" })
    const message = (error as Error).message
    expect(message).toContain("networkConfig.sorobanUrl")
    expect(message).toContain(RPC_PROVIDERS_URL)
    expect(message).toContain("mainnet")
  })
})
