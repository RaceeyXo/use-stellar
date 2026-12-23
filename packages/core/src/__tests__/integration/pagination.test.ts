jest.unmock("@stellar/stellar-sdk")
/**
 * @jest-environment node
 */
import { sendPayment } from "../../actions/sendPayment"
import { fetchTransactionHistoryPage, normalizeTransaction } from "../../queries/transactionHistory"
import { turnPage } from "../../queries/pagination"
import { createFundedAccount, TESTNET, testRuntime } from "./helpers"

jest.setTimeout(180000)

describe("Integration: Pagination", () => {
  it("pages to the next page and restores the order of the previous page", async () => {
    const sender = await createFundedAccount()
    const recipient = await createFundedAccount()

    for (let i = 0; i < 3; i++) {
      await sendPayment(testRuntime(sender), {
        to: recipient.publicKey(),
        asset: "XLM",
        amount: "1",
      })
    }

    const limit = 2
    const first = await fetchTransactionHistoryPage(TESTNET, {
      address: sender.publicKey(),
      limit,
      order: "asc",
    })
    expect(first.hasNext).toBe(true)
    const firstHashes = first.records.map(record => record.hash)
    const firstLedgers = first.records.map(record => record.ledger)

    const next = await turnPage(first.nextCursor, "next", limit)
    expect(next.records.length).toBeGreaterThan(0)

    const previous = await turnPage(next.page.prev, "prev", limit)
    const previousRecords = previous.records.map(normalizeTransaction)
    const previousHashes = previousRecords.map(record => record.hash)
    const previousLedgers = previousRecords.map(record => record.ledger)

    expect(previousHashes).toEqual(firstHashes)
    expect(previousLedgers).toEqual(firstLedgers)
    expect(previousLedgers).toEqual([...previousLedgers].sort((a, b) => a - b))
  })
})
