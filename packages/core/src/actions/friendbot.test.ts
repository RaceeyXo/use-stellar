import { fundWithFriendbot, type FriendbotRuntime } from "./friendbot"
import { NETWORK_CONFIGS, NETWORK_PASSPHRASES } from "../types"
import { resolveNetworkConfig } from "../runtime/network"

// #554: configurable Friendbot URL, mainnet always refused, and a 400 is only
// ALREADY_FUNDED when Friendbot says so.

/** Testnet-only address. */
const ADDRESS = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const LOCAL = {
  horizonUrl: "http://localhost:8000",
  sorobanUrl: "http://localhost:8000/soroban/rpc",
  networkPassphrase: "Standalone Network ; February 2017",
}

const fetchMock = jest.fn()
global.fetch = fetchMock as unknown as typeof fetch

function runtime(
  network: FriendbotRuntime["network"],
  networkConfig: FriendbotRuntime["networkConfig"]
): FriendbotRuntime {
  return {
    network,
    networkConfig,
    wallet: { address: ADDRESS } as FriendbotRuntime["wallet"],
    queryStore: { invalidate: jest.fn() },
  }
}

function respond(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    statusText: "Bad Request",
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  })
}

beforeEach(() => fetchMock.mockReset())

describe("Friendbot URL (#554)", () => {
  it("uses the built-in testnet and futurenet Friendbots", () => {
    expect(NETWORK_CONFIGS.testnet.friendbotUrl).toBe("https://friendbot.stellar.org")
    expect(NETWORK_CONFIGS.futurenet.friendbotUrl).toBe("https://friendbot-futurenet.stellar.org")
    expect(NETWORK_CONFIGS.mainnet.friendbotUrl).toBeUndefined()
  })

  it("funds through a custom network's friendbotUrl", async () => {
    respond(200, {})
    const config = resolveNetworkConfig("custom", {
      ...LOCAL,
      friendbotUrl: " http://localhost:8000/friendbot ",
    })
    await fundWithFriendbot(runtime("custom", config))
    expect(fetchMock).toHaveBeenCalledWith(`http://localhost:8000/friendbot?addr=${ADDRESS}`)
  })

  it("names the option when a custom network has none", async () => {
    const config = resolveNetworkConfig("custom", LOCAL)
    await expect(fundWithFriendbot(runtime("custom", config))).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.stringContaining("networkConfig.friendbotUrl"),
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ["mainnet by name", "mainnet", { ...NETWORK_CONFIGS.mainnet }],
    [
      "mainnet with a friendbotUrl configured",
      "mainnet",
      { ...NETWORK_CONFIGS.mainnet, friendbotUrl: "https://friendbot.example" },
    ],
    [
      "a custom network using the mainnet passphrase",
      "custom",
      {
        ...LOCAL,
        network: "custom",
        networkPassphrase: NETWORK_PASSPHRASES.mainnet,
        friendbotUrl: "https://friendbot.example",
      },
    ],
  ] as const)("refuses %s", async (_name, network, config) => {
    await expect(
      fundWithFriendbot(runtime(network, config as FriendbotRuntime["networkConfig"]))
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("Friendbot 400 responses (#554)", () => {
  const testnet = () => runtime("testnet", NETWORK_CONFIGS.testnet)

  it.each([
    [
      "op_already_exists result code",
      { status: 400, extras: { result_codes: { operations: ["op_already_exists"] } } },
    ],
    [
      "an 'already funded' detail",
      { status: 400, detail: "account already funded to starting balance" },
    ],
    ["a plain-text body", "createAccountAlreadyExist"],
  ])("maps %s to ALREADY_FUNDED", async (_name, body) => {
    respond(400, body)
    await expect(fundWithFriendbot(testnet())).rejects.toMatchObject({ code: "ALREADY_FUNDED" })
  })

  it("keeps the real reason for any other 400", async () => {
    respond(400, { status: 400, detail: "invalid address parameter" })
    const error = await fundWithFriendbot(testnet()).catch(e => e)
    expect(error.code).not.toBe("ALREADY_FUNDED")
    expect(error.message).toContain("invalid address parameter")
  })

  it("invalidates the account after funding", async () => {
    respond(200, {})
    const r = testnet()
    await fundWithFriendbot(r)
    expect(r.queryStore.invalidate).toHaveBeenCalledTimes(1)
  })
})
