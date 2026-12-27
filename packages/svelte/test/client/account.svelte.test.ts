import { Horizon } from "@stellar/stellar-sdk"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useAccount, useAccountExists, useBalance } from "../../src/index.js"
import { TESTNET_ACCOUNT, registerTestWallet, settle, withContext } from "../helpers.js"

const OTHER_ACCOUNT = "GDS3CXXLBJO6MK3W7HQ777S6Y4MNBCBR7BHKV44FS2QC5QKQPZ5EF4OO"
const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" }

/** A Horizon account record, as `loadAccount` resolves it. */
function horizonAccount(id: string, xlm = "100.0000000") {
  return {
    id,
    sequenceNumber: () => "123",
    subentry_count: 1,
    thresholds: { low_threshold: 0, med_threshold: 1, high_threshold: 2 },
    signers: [{ key: id, weight: 1, type: "ed25519_public_key" }],
    data_attr: { greeting: btoa("hello") },
    balances: [
      { asset_type: "native", balance: xlm },
      {
        asset_type: "credit_alphanum4",
        asset_code: USDC.code,
        asset_issuer: USDC.issuer,
        balance: "25.5000000",
        limit: "1000.0000000",
      },
    ],
  } as unknown as Horizon.AccountResponse
}

function horizonError(status: number, type: string): Error {
  return Object.assign(new Error(`Horizon returned ${status}`), {
    response: { status, data: { status, type } },
  })
}

function mockLoadAccount(impl: (address: string) => Promise<Horizon.AccountResponse>) {
  return vi.spyOn(Horizon.Server.prototype, "loadAccount").mockImplementation(impl)
}

afterEach(() => {
  document.body.innerHTML = ""
})

describe("useBalance", () => {
  it("reads the XLM balance and every balance on testnet", async () => {
    const load = mockLoadAccount(async id => horizonAccount(id))
    const { value: xlm, destroy } = withContext(() => useBalance({ address: TESTNET_ACCOUNT }))
    expect(xlm.balance).toBeNull()
    await settle()

    expect(load).toHaveBeenCalledWith(TESTNET_ACCOUNT)
    expect(xlm.balance).toBe("100.0000000")
    expect(xlm.balances).toHaveLength(2)
    expect(xlm.loading).toBe(false)
    expect(xlm.error).toBeNull()
    destroy()
  })

  it("picks an issued asset's balance", async () => {
    mockLoadAccount(async id => horizonAccount(id))
    const { value, destroy } = withContext(() =>
      useBalance({ address: TESTNET_ACCOUNT, asset: USDC })
    )
    await settle()
    expect(value.balance).toBe("25.5000000")
    destroy()
  })

  it("follows a getter over $state, and stays idle on an empty address", async () => {
    const load = mockLoadAccount(async id => horizonAccount(id, id === OTHER_ACCOUNT ? "7" : "1"))
    const input = $state<{ address: string | null }>({ address: null })
    const { value, destroy } = withContext(() => useBalance(() => ({ address: input.address })))
    await settle()
    expect(load).not.toHaveBeenCalled()
    expect(value.loading).toBe(false)

    input.address = TESTNET_ACCOUNT
    await settle()
    expect(value.balance).toBe("1")

    input.address = OTHER_ACCOUNT
    await settle()
    expect(value.balance).toBe("7")
    expect(load).toHaveBeenCalledTimes(2)
    destroy()
  })

  it("defaults to the connected wallet's address", async () => {
    registerTestWallet("freighter")
    const load = mockLoadAccount(async id => horizonAccount(id))
    const { value, runtime, destroy } = withContext(() => useBalance())
    await settle()
    expect(load).not.toHaveBeenCalled()

    await runtime.connect("freighter")
    await settle()
    expect(load).toHaveBeenCalledWith(TESTNET_ACCOUNT)
    expect(value.balance).toBe("100.0000000")
    destroy()
  })

  it.each([
    [404, "not_found", "ACCOUNT_NOT_FOUND"],
    [500, "server_error", "NETWORK_ERROR"],
  ])("reports a %i as a StellarError with the React code", async (status, type, code) => {
    mockLoadAccount(async () => {
      throw horizonError(status, type)
    })
    const { value, destroy } = withContext(() =>
      useBalance({ address: TESTNET_ACCOUNT, maxRetries: 0 })
    )
    await settle()
    expect(value.error?.code).toBe(code)
    expect(value.balance).toBeNull()
    expect(value.loading).toBe(false)
    destroy()
  })
})

describe("useAccount", () => {
  it("maps the account record", async () => {
    mockLoadAccount(async id => horizonAccount(id))
    const { value, destroy } = withContext(() => useAccount({ address: TESTNET_ACCOUNT }))
    await settle()
    expect(value.account).toMatchObject({
      address: TESTNET_ACCOUNT,
      sequence: "123",
      subentryCount: 1,
      thresholds: { lowThreshold: 0, medThreshold: 1, highThreshold: 2 },
      data: { greeting: "hello" },
    })
    expect(value.isStale).toBe(false)
    destroy()
  })

  it("shares one request with useBalance and useAccountExists on the same address", async () => {
    const load = mockLoadAccount(async id => horizonAccount(id))
    const { value, destroy } = withContext(() => ({
      balance: useBalance({ address: TESTNET_ACCOUNT }),
      account: useAccount({ address: TESTNET_ACCOUNT }),
      exists: useAccountExists({ address: TESTNET_ACCOUNT }),
    }))
    await settle()

    expect(load).toHaveBeenCalledTimes(1)
    expect(value.balance.balance).toBe("100.0000000")
    expect(value.account.account?.balances).toHaveLength(2)
    expect(value.exists.exists).toBe(true)
    destroy()
  })

  it("keeps the last account and marks it stale when a refresh fails", async () => {
    const load = mockLoadAccount(async id => horizonAccount(id))
    const { value, destroy } = withContext(() =>
      useAccount({ address: TESTNET_ACCOUNT, maxRetries: 0 })
    )
    await settle()
    load.mockImplementation(async () => {
      throw horizonError(500, "server_error")
    })
    value.refetch()
    await settle()
    expect(value.account?.address).toBe(TESTNET_ACCOUNT)
    expect(value.error?.code).toBe("NETWORK_ERROR")
    expect(value.isStale).toBe(true)
    destroy()
  })

  it("refetches from the new endpoints after a network switch", async () => {
    const load = mockLoadAccount(async id => horizonAccount(id))
    const { value, runtime, destroy } = withContext(() => useAccount({ address: TESTNET_ACCOUNT }))
    await settle()
    runtime.switchNetwork("futurenet")
    await settle()
    expect(load).toHaveBeenCalledTimes(2)
    expect(value.account?.address).toBe(TESTNET_ACCOUNT)
    destroy()
  })
})

describe("useAccountExists", () => {
  it("reports a funded account", async () => {
    mockLoadAccount(async id => horizonAccount(id))
    const { value, destroy } = withContext(() => useAccountExists({ address: TESTNET_ACCOUNT }))
    expect(value.exists).toBeNull()
    await settle()
    expect(value.exists).toBe(true)
    expect(value.reason).toBe("exists")
    expect(value.error).toBeNull()
    destroy()
  })

  it("reports an unfunded account as not_funded, not as an error", async () => {
    mockLoadAccount(async () => {
      throw horizonError(404, "not_found")
    })
    const { value, destroy } = withContext(() => useAccountExists({ address: TESTNET_ACCOUNT }))
    await settle()
    expect(value.exists).toBe(false)
    expect(value.reason).toBe("not_funded")
    expect(value.error).toBeNull()
    expect(value.loading).toBe(false)
    destroy()
  })

  it("rejects a malformed address without a request", async () => {
    const load = mockLoadAccount(async id => horizonAccount(id))
    const { value, destroy } = withContext(() => useAccountExists({ address: "GNOTANADDRESS" }))
    await settle()
    expect(load).not.toHaveBeenCalled()
    expect(value.exists).toBe(false)
    expect(value.reason).toBe("invalid_format")
    expect(value.loading).toBe(false)
    destroy()
  })

  it("is idle without an address, and surfaces other failures as errors", async () => {
    mockLoadAccount(async () => {
      throw horizonError(429, "rate_limit_exceeded")
    })
    const input = $state<{ address: string | null }>({ address: "" })
    const { value, destroy } = withContext(() =>
      useAccountExists(() => ({ address: input.address, maxRetries: 0 }))
    )
    await settle()
    expect(value.reason).toBe("idle")
    expect(value.exists).toBeNull()

    input.address = TESTNET_ACCOUNT
    await settle()
    expect(value.error?.code).toBe("RATE_LIMITED")
    expect(value.exists).toBeNull()
    destroy()
  })

  it("does not leave useBalance with an exists-shaped cache entry", async () => {
    // React's and Vue's useAccountExists store { exists, reason } under the
    // account key. Here every account read stores the account itself.
    mockLoadAccount(async id => horizonAccount(id))
    const first = withContext(() => useAccountExists({ address: TESTNET_ACCOUNT }))
    await settle()
    const second = withContext(() => useBalance({ address: TESTNET_ACCOUNT }), first.runtime)
    await settle()
    expect(second.value.balance).toBe("100.0000000")
    second.destroy()
    first.destroy()
  })
})
