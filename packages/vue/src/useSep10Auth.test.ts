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
