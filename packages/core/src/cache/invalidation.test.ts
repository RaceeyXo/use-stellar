import { Keypair, MuxedAccount, Account } from "@stellar/stellar-sdk"
import { QueryStore } from "./store"
import {
  accountKey,
  claimableBalanceKey,
  paymentsKey,
  transactionHistoryKey,
  tradesKey,
} from "./keys"
import { offersKey } from "../queries/offers"
import { orderBookKey } from "../queries/orderBook"
import {
  invalidateAccountData,
  invalidateOrderBooks,
  toBaseAccount,
  TRADING_ACCOUNT_DATA_KINDS,
} from "./invalidation"

const HORIZON = "https://horizon-testnet.stellar.org"
const config = { horizonUrl: HORIZON }
const A = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

function seeded(addresses: string[]) {
  const store = new QueryStore()
  const keys: Record<string, Array<readonly unknown[]>> = {}
  for (const address of addresses) {
    keys[address] = [
      accountKey(HORIZON, "testnet", address),
      paymentsKey(HORIZON, "testnet", address, 10, "desc", undefined),
      paymentsKey(HORIZON, "testnet", address, 10, "desc", "123"),
      transactionHistoryKey(HORIZON, "testnet", address, 20, "desc", undefined),
      claimableBalanceKey(HORIZON, "testnet", address),
      [...claimableBalanceKey(HORIZON, "testnet", address), 10, "next", "000009"],
      offersKey(HORIZON, "testnet", address, 10, "desc"),
      tradesKey(HORIZON, "testnet", address, "XLM", "USDC", 20, "desc"),
    ]
    keys[address].forEach(key => store.setData(key, "cached"))
  }
  return { store, keys }
}

describe("invalidateAccountData", () => {
  it("marks every page of the named account stale and leaves other accounts fresh", () => {
    const { store, keys } = seeded([A, B])
    invalidateAccountData(store, config, "testnet", [A])
    const [account, payments, paymentsPage2, history, claimable, claimablePage2, offers, trades] =
      keys[A]
    for (const key of [account, payments, paymentsPage2, history, claimable, claimablePage2])
      expect(store.isFresh(key)).toBe(false)
    // Not in the default kinds.
    expect(store.isFresh(offers)).toBe(true)
    expect(store.isFresh(trades)).toBe(true)
    keys[B].forEach(key => expect(store.isFresh(key)).toBe(true))
  })

  it("covers offers and trades for trading writes", () => {
    const { store, keys } = seeded([A])
    invalidateAccountData(store, config, "testnet", [A], TRADING_ACCOUNT_DATA_KINDS)
    keys[A].forEach(key => expect(store.isFresh(key)).toBe(false))
  })

  it("does not match an account whose address merely starts the same way", () => {
    const { store, keys } = seeded([A])
    const lookalike = A.slice(0, 50)
    invalidateAccountData(store, config, "testnet", [lookalike])
    keys[A].forEach(key => expect(store.isFresh(key)).toBe(true))
  })

  it("only touches the given network and Horizon", () => {
    const { store, keys } = seeded([A])
    invalidateAccountData(store, { horizonUrl: "https://horizon.stellar.org" }, "mainnet", [A])
    keys[A].forEach(key => expect(store.isFresh(key)).toBe(true))
  })

  it("reduces a muxed destination to its base account and skips non-accounts", () => {
    const base = Keypair.random().publicKey()
    const muxed = new MuxedAccount(new Account(base, "0"), "7").accountId()
    expect(toBaseAccount(muxed)).toBe(base)
    expect(toBaseAccount("bob*example.com")).toBeNull()
    expect(toBaseAccount("CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC")).toBeNull()

    const { store, keys } = seeded([base])
    invalidateAccountData(store, config, "testnet", [muxed, "bob*example.com", null, undefined])
    expect(store.isFresh(keys[base][0])).toBe(false)
  })

  it("falls back to the account entry for a store without invalidatePrefix", () => {
    const invalidate = jest.fn()
    invalidateAccountData({ invalidate }, config, "testnet", [A, A, B])
    expect(invalidate.mock.calls).toEqual([
      [accountKey(HORIZON, "testnet", A)],
      [accountKey(HORIZON, "testnet", B)],
    ])
  })

  it("does nothing without a store", () => {
    expect(() => invalidateAccountData(undefined, config, "testnet", [A])).not.toThrow()
  })
})

describe("invalidateOrderBooks", () => {
  it("marks every order book on the network stale and no other data", () => {
    const { store, keys } = seeded([A])
    const book = orderBookKey(HORIZON, "testnet", "XLM", { code: "USDC", issuer: B }, 20)
    const otherNetwork = orderBookKey("https://horizon.stellar.org", "mainnet", "XLM", "XLM", 20)
    store.setData(book, "cached")
    store.setData(otherNetwork, "cached")
    invalidateOrderBooks(store, config, "testnet")
    expect(store.isFresh(book)).toBe(false)
    expect(store.isFresh(otherNetwork)).toBe(true)
    keys[A].forEach(key => expect(store.isFresh(key)).toBe(true))
  })
})
