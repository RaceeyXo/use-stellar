import { renderToString } from "@vue/server-renderer"
import { createSSRApp, defineComponent, h, ref } from "vue"
import { accountKey, StellarError } from "use-stellar/core"
import { createStellarPlugin } from "./plugin"
import { createStellarTestHarness, type StellarTestHarness } from "./test-utils"
import { useAccount } from "./useAccount"
import { useBalance } from "./useBalance"

jest.mock("@stellar/stellar-sdk", () => {
  const sdk = jest.requireActual<typeof import("@stellar/stellar-sdk")>("@stellar/stellar-sdk")
  return {
    ...sdk,
    Horizon: { ...sdk.Horizon, Server: jest.fn(() => ({ loadAccount: mockLoadAccount })) },
  }
})

const mockLoadAccount = jest.fn()
const ADDR_A = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const ADDR_B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
let harness: StellarTestHarness

function settle(): Promise<void> {
  return new Promise(resolve => setImmediate(resolve))
}

beforeEach(() => {
  mockLoadAccount.mockReset()
  mockLoadAccount.mockImplementation(async (address: string) => ({
    id: address,
    sequenceNumber: () => "123",
    balances: [{ asset_type: "native", balance: "100.0000000" }],
    subentry_count: 1,
    thresholds: { low_threshold: 1, med_threshold: 2, high_threshold: 3 },
    signers: [{ key: address, weight: 1, type: "ed25519_public_key" }],
  }))
  harness = createStellarTestHarness({ network: "testnet" })
})

afterEach(() => {
  harness.dispose()
  harness.runtime.queryStore.clear()
})

test("two account readers and a balance reader share one Horizon request", async () => {
  const [first, second, balance] = harness.run(
    () =>
      [
        useAccount({ address: ADDR_A }),
        useAccount({ address: ADDR_A }),
        useBalance({ address: ADDR_A }),
      ] as const
  )
  expect(first.loading.value).toBe(true)
  await settle()

  expect(mockLoadAccount).toHaveBeenCalledTimes(1)
  expect(mockLoadAccount).toHaveBeenCalledWith(ADDR_A)
  expect(first.account.value).toEqual({
    address: ADDR_A,
    sequence: "123",
    balances: [{ asset: "XLM", balance: "100.0000000" }],
    subentryCount: 1,
    thresholds: { lowThreshold: 1, medThreshold: 2, highThreshold: 3 },
    signers: [{ key: ADDR_A, weight: 1, type: "ed25519_public_key" }],
  })
  expect(second.account.value).toBe(first.account.value)
  expect(balance.balance.value).toBe("100.0000000")
  expect(first.loading.value).toBe(false)
})

test("follows a reactive getter and clears results when the address becomes empty", async () => {
  const address = ref<string | null | undefined>(null)
  const result = harness.run(() => useAccount({ address: () => address.value }))
  expect(result.loading.value).toBe(false)
  expect(result.error.value).toBeNull()
  expect(mockLoadAccount).not.toHaveBeenCalled()

  address.value = ADDR_A
  await settle()
  expect(result.account.value?.address).toBe(ADDR_A)
  address.value = ADDR_B
  await settle()
  expect(result.account.value?.address).toBe(ADDR_B)

  address.value = " "
  await settle()
  expect(result.account.value).toBeNull()
  expect(result.error.value).toBeNull()
  expect(result.loading.value).toBe(false)
  await result.refetch()
  address.value = undefined
  await settle()
  expect(mockLoadAccount).toHaveBeenCalledTimes(2)
})

test("an in-flight retry keeps its original address after the input changes", async () => {
  jest.useFakeTimers()
  try {
    mockLoadAccount.mockRejectedValueOnce({
      response: { status: 429, headers: { "retry-after": "1" } },
    })
    const address = ref(ADDR_A)
    const result = harness.run(() => useAccount({ address, maxRetries: 1 }))
    await jest.advanceTimersByTimeAsync(0)
    address.value = ADDR_B
    await jest.advanceTimersByTimeAsync(1_000)

    expect(mockLoadAccount.mock.calls).toEqual([[ADDR_A], [ADDR_B], [ADDR_A]])
    expect(result.account.value?.address).toBe(ADDR_B)
  } finally {
    jest.useRealTimers()
  }
})

test("defaults to the runtime address and unsubscribes when the scope stops", async () => {
  const { runtime } = harness
  const result = harness.run(() => useAccount())
  runtime.setWalletAddress(ADDR_A)
  await settle()

  expect(result.account.value?.address).toBe(ADDR_A)
  const key = accountKey(runtime.networkConfig.horizonUrl, runtime.networkConfig.network, ADDR_A)
  expect(runtime.queryStore.getSnapshot(key)?.subscribers).toBe(1)
  harness.dispose()
  expect(runtime.queryStore.getSnapshot(key)?.subscribers).toBe(0)

  runtime.setWalletAddress(ADDR_B)
  await settle()
  await result.refetch()
  expect(mockLoadAccount).toHaveBeenCalledTimes(1)
})

test.each([
  [{ response: { status: 404 } }, "ACCOUNT_NOT_FOUND"],
  [{ response: { status: 429 } }, "RATE_LIMITED"],
  [new Error("Network Error"), "NETWORK_ERROR"],
])("exposes the core error code for %p", async (failure, code) => {
  mockLoadAccount.mockRejectedValueOnce(failure)
  const result = harness.run(() => useAccount({ address: ADDR_A, maxRetries: 0 }))
  await settle()

  expect(result.account.value).toBeNull()
  expect(result.error.value).toBeInstanceOf(StellarError)
  expect(result.error.value?.code).toBe(code)
  expect(result.isStale.value).toBe(false)
})

test("refetch bypasses freshness and keeps the last good result on error", async () => {
  const result = harness.run(() =>
    useAccount({ address: ADDR_A, staleTime: 60_000, maxRetries: 0 })
  )
  await settle()
  const account = result.account.value
  mockLoadAccount.mockRejectedValueOnce(new Error("Network Error"))
  await result.refetch()
  expect(result.account.value).toBe(account)
  expect(result.isStale.value).toBe(true)

  await result.refetch()
  expect(mockLoadAccount).toHaveBeenCalledTimes(3)
  expect(result.error.value).toBeNull()
  expect(result.isStale.value).toBe(false)
})

test("does not fetch while rendering on the server", async () => {
  const app = createSSRApp(
    defineComponent({
      setup() {
        const { account, loading } = useAccount({ address: ADDR_A })
        return () => h("span", loading.value ? "loading" : (account.value?.address ?? "idle"))
      },
    })
  )
  app.use(createStellarPlugin({ network: "testnet" }))
  expect(await renderToString(app)).toContain("idle")
  expect(mockLoadAccount).not.toHaveBeenCalled()
})
