import { Federation } from "@stellar/stellar-sdk"
import { renderToString } from "@vue/server-renderer"
import { federationKey, StellarError } from "use-stellar/core"
import { createSSRApp, defineComponent, h, isReadonly, nextTick, ref } from "vue"
import { createStellarPlugin } from "./plugin"
import { createStellarTestHarness } from "./test-utils"
import { useFederationLookup } from "./useFederationLookup"

const ALICE = "alice*testnet.example.org"
const BOB = "bob*testnet.example.org"
const ACCOUNT_ID = "GCLQQPXAP3DFZYYQ47VQQHEBEQRF7KVI4A5K5CYJPJBKQ4A7FA6QMGHT"
const resolveAddress = jest.spyOn(Federation.Server, "resolve")
const harnesses: ReturnType<typeof createStellarTestHarness>[] = []

function createHarness() {
  const harness = createStellarTestHarness({ network: "testnet" })
  harnesses.push(harness)
  return harness
}

function fixture(address: string) {
  return { stellar_address: address, account_id: ACCOUNT_ID, memo_type: "text", memo: "invoice" }
}

function flush(): Promise<void> {
  return new Promise(done => setImmediate(done))
}

beforeEach(() => {
  resolveAddress.mockReset()
  resolveAddress.mockImplementation(async address => fixture(address))
})

afterEach(() => {
  for (const harness of harnesses.splice(0)) {
    harness.dispose()
    harness.runtime.queryStore.clear()
  }
  jest.useRealTimers()
})

afterAll(() => resolveAddress.mockRestore())

test("shares one SDK request and the core cache key across two consumers", async () => {
  const harness = createHarness()
  const first = harness.run(() => useFederationLookup({ address: ` ${ALICE} ` }))
  const second = harness.run(() => useFederationLookup({ address: () => ALICE }))

  expect(first.loading.value).toBe(true)
  await flush()

  expect(resolveAddress).toHaveBeenCalledTimes(1)
  expect(resolveAddress).toHaveBeenCalledWith(ALICE)
  expect(first.record.value).toEqual({
    stellarAddress: ALICE,
    accountId: ACCOUNT_ID,
    memoType: "text",
    memo: "invoice",
  })
  expect(second.record.value).toEqual(first.record.value)
  expect(harness.runtime.queryStore.getSnapshot(federationKey(ALICE))?.data).toEqual(
    first.record.value
  )
  expect(first.loading.value).toBe(false)
  expect(first.error.value).toBeNull()
  expect([first.record, first.loading, first.error].every(isReadonly)).toBe(true)
})

test("reacts to address changes and leaves null or empty input idle", async () => {
  const harness = createHarness()
  const address = ref<string | null>(null)
  const result = harness.run(() => useFederationLookup({ address }))

  expect(result.record.value).toBeNull()
  expect(result.loading.value).toBe(false)
  expect(result.error.value).toBeNull()
  expect(resolveAddress).not.toHaveBeenCalled()

  address.value = ALICE
  await flush()
  expect(result.record.value?.stellarAddress).toBe(ALICE)
  address.value = BOB
  await flush()
  expect(result.record.value?.stellarAddress).toBe(BOB)

  address.value = "   "
  await flush()
  await result.refetch()
  expect(result.record.value).toBeNull()
  expect(result.error.value).toBeNull()
  expect(resolveAddress.mock.calls).toEqual([[ALICE], [BOB]])
})

test("uses a federated watch address only when the option is omitted", async () => {
  const harness = createHarness()
  const fallback = harness.run(() => useFederationLookup())
  const explicit = harness.run(() => useFederationLookup({ address: ref(undefined) }))
  harness.runtime.setWalletAddress(ACCOUNT_ID)
  await flush()
  expect(fallback.error.value).toBeNull()
  expect(resolveAddress).not.toHaveBeenCalled()

  harness.runtime.setWalletAddress(ALICE)
  await flush()
  expect(fallback.record.value?.stellarAddress).toBe(ALICE)
  expect(explicit.record.value).toBeNull()
  expect(resolveAddress).toHaveBeenCalledTimes(1)
})

test("validates malformed input without calling the SDK", async () => {
  const harness = createHarness()
  const result = harness.run(() => useFederationLookup({ address: "alice.example.org" }))
  await result.refetch()
  expect(result.error.value?.code).toBe("VALIDATION_ERROR")
  expect(result.loading.value).toBe(false)
  expect(resolveAddress).not.toHaveBeenCalled()
})

test.each([
  [{ response: { status: 404 } }, "ACCOUNT_NOT_FOUND"],
  [{ response: { status: 429 } }, "RATE_LIMITED"],
  [new Error("Failed to fetch"), "NETWORK_ERROR"],
])("uses the core StellarError mapping for %p", async (error, code) => {
  resolveAddress.mockRejectedValueOnce(error)
  const harness = createHarness()
  const result = harness.run(() => useFederationLookup({ address: ALICE, maxRetries: 0 }))
  await flush()
  expect(result.error.value).toBeInstanceOf(StellarError)
  expect(result.error.value?.code).toBe(code)
  expect(result.record.value).toBeNull()
  expect(result.loading.value).toBe(false)

  await result.refetch()
  expect(result.error.value).toBeNull()
  expect(result.record.value?.accountId).toBe(ACCOUNT_ID)
})

test("keeps a retry bound to its original address and cache entry", async () => {
  jest.useFakeTimers()
  resolveAddress.mockRejectedValueOnce({
    response: { status: 429, headers: { "retry-after": "1" } },
  })
  const harness = createHarness()
  const address = ref(ALICE)
  const result = harness.run(() => useFederationLookup({ address }))
  await jest.advanceTimersByTimeAsync(0)

  address.value = BOB
  await nextTick()
  await jest.advanceTimersByTimeAsync(1000)

  expect(resolveAddress.mock.calls).toEqual([[ALICE], [BOB], [ALICE]])
  expect(harness.runtime.queryStore.getSnapshot(federationKey(ALICE))?.data).toMatchObject({
    stellarAddress: ALICE,
  })
  expect(result.record.value?.stellarAddress).toBe(BOB)
})

test("stops the reactive lookup after the consumer scope is disposed", async () => {
  const harness = createHarness()
  const address = ref(ALICE)
  const result = harness.run(() => useFederationLookup({ address }))
  await flush()
  harness.dispose()

  address.value = BOB
  await flush()
  await result.refetch()
  expect(resolveAddress.mock.calls).toEqual([[ALICE]])
  expect(harness.runtime.queryStore.getSnapshot(federationKey(ALICE))?.subscribers).toBe(0)
})

test("renders an idle state on the server without calling the SDK", async () => {
  const app = createSSRApp(
    defineComponent({
      setup() {
        const result = useFederationLookup({ address: ALICE })
        return () => h("span", result.loading.value ? "Resolving" : "Idle")
      },
    })
  )
  app.use(createStellarPlugin({ network: "testnet" }))
  expect(await renderToString(app)).toContain("Idle")
  expect(resolveAddress).not.toHaveBeenCalled()
})
