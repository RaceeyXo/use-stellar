import { createSSRApp, defineComponent, h } from "vue"
import { renderToString } from "@vue/server-renderer"
import { ref } from "vue"
import * as core from "use-stellar/core"
import { createStellarPlugin } from "./plugin"
import { createStellarTestHarness } from "./test-utils"
import { useAccountExists } from "./useAccountExists"
import { useBalance } from "./useBalance"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  fetchAccount: jest.fn(),
}))

const fetchAccount = core.fetchAccount as jest.MockedFunction<typeof core.fetchAccount>
const ADDR = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const ACCOUNT: core.AccountInfo = {
  address: ADDR,
  sequence: "1",
  balances: [{ asset: "XLM", balance: "100.0000000" }] as core.Balance[],
  subentryCount: 0,
  thresholds: { lowThreshold: 0, medThreshold: 0, highThreshold: 0 },
  signers: [],
}

async function flush(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  fetchAccount.mockResolvedValue(ACCOUNT)
})

test("shares one request and drops subscribers when the scope is disposed", async () => {
  let resolve!: (value: core.AccountInfo) => void
  fetchAccount.mockReturnValueOnce(new Promise(done => (resolve = done)))
  const harness = createStellarTestHarness({ network: "testnet" })
  const first = harness.run(() => useAccountExists({ address: ADDR }))
  const second = harness.run(() => useAccountExists({ address: ADDR }))
  const key = core.accountKey(
    harness.runtime.networkConfig.horizonUrl,
    harness.runtime.networkConfig.network,
    ADDR
  )
  expect(fetchAccount).toHaveBeenCalledTimes(1)
  expect(harness.runtime.queryStore.getSnapshot(key)?.subscribers).toBe(2)
  resolve(ACCOUNT)
  await flush()
  expect(first.exists.value).toBe(true)
  expect(second.exists.value).toBe(true)
  harness.dispose()
  expect(harness.runtime.queryStore.getSnapshot(key)?.subscribers).toBe(0)
})

test("an empty address stays idle and a ref change refetches", async () => {
  const harness = createStellarTestHarness({ network: "testnet" })
  const address = ref<string | null>(null)
  const result = harness.run(() => useAccountExists({ address }))
  expect(result.exists.value).toBeNull()
  expect(result.error.value).toBeNull()
  expect(fetchAccount).not.toHaveBeenCalled()
  address.value = ADDR
  await flush()
  expect(fetchAccount).toHaveBeenCalledTimes(1)
  harness.dispose()
})

test("an unfunded account is exists false without an error", async () => {
  fetchAccount.mockRejectedValue(core.createStellarError("ACCOUNT_NOT_FOUND"))
  const harness = createStellarTestHarness({ network: "testnet" })
  const result = harness.run(() => useAccountExists({ address: ADDR }))
  await flush()
  expect(result.exists.value).toBe(false)
  expect(result.reason.value).toBe("not_funded")
  expect(result.error.value).toBeNull()
  harness.dispose()
})

test("429 and network failures keep the React error codes", async () => {
  const harness = createStellarTestHarness({ network: "testnet" })
  fetchAccount.mockRejectedValueOnce({ response: { status: 429 } })
  const limited = harness.run(() => useAccountExists({ address: ADDR, maxRetries: 0 }))
  await flush()
  expect(limited.error.value?.code).toBe("RATE_LIMITED")

  fetchAccount.mockRejectedValueOnce(new Error("Failed to fetch"))
  await limited.refetch()
  await flush()
  expect(limited.error.value?.code).toBe("NETWORK_ERROR")
  harness.dispose()
})

// #753: useAccountExists used to cache { exists, reason } under the account
// key, which useBalance then read as an account with no balances.
test("shares one request and one data shape with useBalance", async () => {
  const harness = createStellarTestHarness({ network: "testnet" })
  const exists = harness.run(() => useAccountExists({ address: ADDR }))
  await flush()
  const balance = harness.run(() => useBalance({ address: ADDR }))
  await flush()
  expect(exists.exists.value).toBe(true)
  expect(balance.balance.value).toBe("100.0000000")
  expect(fetchAccount).toHaveBeenCalledTimes(1)
  harness.dispose()
})

test("renders on the server without fetching", async () => {
  const app = createSSRApp(
    defineComponent({
      setup() {
        const result = useAccountExists({ address: ADDR })
        return () => h("span", result.loading.value ? "loading" : "idle")
      },
    })
  )
  app.use(createStellarPlugin({ network: "testnet" }))
  expect(await renderToString(app)).toContain("idle")
  expect(fetchAccount).not.toHaveBeenCalled()
})
