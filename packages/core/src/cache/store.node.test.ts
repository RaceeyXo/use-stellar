/** @jest-environment node */

import { QueryStore } from "./store"
import { accountKey } from "./keys"

// SSR servers and test runners run the store in Node, where a pending timer
// keeps the process alive. An eviction scheduled for `gcTime` (5 minutes by
// default) must not: a Jest run of one file used to hang until it fired.
test("a pending eviction does not keep a Node process alive", () => {
  const store = new QueryStore({ gcTime: 300_000 })
  const probe = setTimeout(() => {}, 0)
  const unref = jest.spyOn(Object.getPrototypeOf(probe) as { unref: () => unknown }, "unref")
  clearTimeout(probe)

  const key = accountKey("https://horizon-testnet.stellar.org", "testnet", "GABC...")
  const unsubscribe = store.subscribe(key, () => {})
  store.setData(key, { balance: "100" })
  unsubscribe()

  expect(unref).toHaveBeenCalledTimes(1)
  unref.mockRestore()
  store.clear()
})
