/**
 * @jest-environment node
 *
 * Server rendering has no `window`. This runs in Jest's node environment
 * rather than deleting `window` from jsdom, which jsdom 30 no longer allows.
 */
import { createSSRApp } from "vue"
import { getWalletAdapter, readWalletSession } from "use-stellar/core"
import { createStellarPlugin, restoreWalletSession, useStellarRuntime } from "./plugin"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  getWalletAdapter: jest.fn(),
  readWalletSession: jest.fn(),
  onlineManager: { isOnline: () => true },
}))
const read = readWalletSession as jest.Mock
const getAdapter = getWalletAdapter as jest.Mock

test("SSR plugin installation and direct restoration never touch storage or wallets", async () => {
  expect(typeof window).toBe("undefined")
  read.mockResolvedValue({
    wallet: "freighter",
    address: "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5",
    chain: "stellar:testnet",
  })
  const app = createSSRApp({})
  app.use(createStellarPlugin({ network: "testnet", autoConnect: true }))
  const value = app.runWithContext(useStellarRuntime)
  await restoreWalletSession(value)
  expect(read).not.toHaveBeenCalled()
  expect(getAdapter).not.toHaveBeenCalled()
  expect(value.wallet.connecting).toBe(false)
  value.queryStore.clear()
})
