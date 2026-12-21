import * as core from "use-stellar/core"
import { createStellarTestHarness } from "./test-utils"
import { useSep10Auth } from "./useSep10Auth"

// #546: the Vue composable kept its token across account switches, so
// account A's token was reported for account B.

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  authenticateSep10: jest.fn(),
}))

const authenticateSep10 = core.authenticateSep10 as jest.MockedFunction<
  typeof core.authenticateSep10
>

/** Testnet-only addresses. */
const ACCOUNT_A = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const ACCOUNT_B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const jwt = () =>
  `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.sig`

function connectedAs(harness: ReturnType<typeof createStellarTestHarness>, address: string) {
  harness.runtime.setWallet({
    ...harness.runtime.wallet,
    connected: true,
    address,
    wallet: "freighter",
    network: "testnet",
    walletNetwork: "testnet",
  })
}

test("switching accounts never reports A's token for B", async () => {
  const token = jwt()
  authenticateSep10.mockResolvedValue(token)
  const harness = createStellarTestHarness({ network: "testnet" })
  connectedAs(harness, ACCOUNT_A)
  const auth = harness.run(() => useSep10Auth({ homeDomain: "testanchor.stellar.org" }))

  await auth.authenticate()
  expect(auth.token.value).toBe(token)
  expect(auth.authenticated.value).toBe(true)

  connectedAs(harness, ACCOUNT_B)
  expect(auth.token.value).toBeNull()
  expect(auth.authenticated.value).toBe(false)
  harness.dispose()
})

test("a network switch hides the token", async () => {
  authenticateSep10.mockResolvedValue(jwt())
  const harness = createStellarTestHarness({ network: "testnet" })
  connectedAs(harness, ACCOUNT_A)
  const auth = harness.run(() => useSep10Auth({ homeDomain: "testanchor.stellar.org" }))
  await auth.authenticate()

  harness.runtime.switchNetwork("futurenet")
  expect(auth.token.value).toBeNull()
  harness.dispose()
})

test("logout clears the token", async () => {
  authenticateSep10.mockResolvedValue(jwt())
  const harness = createStellarTestHarness({ network: "testnet" })
  connectedAs(harness, ACCOUNT_A)
  const auth = harness.run(() => useSep10Auth({ homeDomain: "testanchor.stellar.org" }))
  await auth.authenticate()

  auth.logout()
  expect(auth.token.value).toBeNull()
  harness.dispose()
})

describe("persistence, storage and expiry (#547)", () => {
  const key = `sep10_jwt_testanchor.stellar.org_${ACCOUNT_A}_testnet`
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve()
  }
  const expiringIn = (ms: number) =>
    `header.${btoa(JSON.stringify({ exp: Math.floor((Date.now() + ms) / 1000) }))}.sig`

  afterEach(() => jest.useRealTimers())

  /** A synchronous in-memory adapter (Vue tests run in Node, without localStorage). */
  const memory = () => {
    const data = new Map<string, string>()
    return {
      data,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    }
  }

  test("restores from an async adapter, loading while it reads", async () => {
    const token = expiringIn(3_600_000)
    const storage = {
      getItem: jest.fn(async () => token),
      setItem: jest.fn(async () => undefined),
      removeItem: jest.fn(async () => undefined),
    }
    const harness = createStellarTestHarness({ network: "testnet" })
    connectedAs(harness, ACCOUNT_A)
    const auth = harness.run(() =>
      useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true, storage })
    )
    expect(auth.loading.value).toBe(true)
    await flush()
    expect(auth.token.value).toBe(token)
    expect(auth.loading.value).toBe(false)
    expect(storage.getItem).toHaveBeenCalledWith(key)
    harness.dispose()
  })

  test("saves on authenticate and removes on logout", async () => {
    const token = expiringIn(3_600_000)
    authenticateSep10.mockResolvedValue(token)
    const harness = createStellarTestHarness({ network: "testnet" })
    connectedAs(harness, ACCOUNT_A)
    const storage = memory()
    const auth = harness.run(() =>
      useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true, storage })
    )
    await auth.authenticate()
    expect(storage.data.get(key)).toBe(token)
    auth.logout()
    await flush()
    expect(storage.data.has(key)).toBe(false)
    harness.dispose()
  })

  test("expires on time and leaves no timer after dispose", async () => {
    jest.useFakeTimers()
    authenticateSep10.mockResolvedValue(expiringIn(5_000))
    const harness = createStellarTestHarness({ network: "testnet" })
    connectedAs(harness, ACCOUNT_A)
    const auth = harness.run(() => useSep10Auth({ homeDomain: "testanchor.stellar.org" }))
    await auth.authenticate()
    expect(auth.authenticated.value).toBe(true)

    jest.advanceTimersByTime(6_000)
    expect(auth.authenticated.value).toBe(false)

    authenticateSep10.mockResolvedValue(expiringIn(60_000))
    await auth.authenticate()
    expect(jest.getTimerCount()).toBe(1)
    harness.dispose()
    expect(jest.getTimerCount()).toBe(0)
  })
})
