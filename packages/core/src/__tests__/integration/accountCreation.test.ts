jest.unmock("@stellar/stellar-sdk")
/**
 * @jest-environment node
 */
import { Keypair } from "@stellar/stellar-sdk"
import { createAccount } from "../../actions/createAccount"
import { createFundedAccount, testnetServer, testRuntime } from "./helpers"

jest.setTimeout(120000)

describe("Integration: Account creation", () => {
  const server = testnetServer()

  it("creates and funds a new testnet account", async () => {
    const funder = await createFundedAccount()
    const destination = Keypair.random()

    const result = await createAccount(testRuntime(funder), {
      destination: destination.publicKey(),
      startingBalance: "5",
    })
    expect(result.status).toBe("success")
    expect(result.hash).toMatch(/^[0-9a-f]{64}$/)

    const account = await server.loadAccount(destination.publicKey())
    expect(account.accountId()).toBe(destination.publicKey())
    const native = account.balances.find(b => b.asset_type === "native")
    expect(native).toBeDefined()
    expect(parseFloat(native!.balance)).toBeGreaterThanOrEqual(5)
  })
})
