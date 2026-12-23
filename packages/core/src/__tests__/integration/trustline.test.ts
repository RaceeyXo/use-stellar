jest.unmock("@stellar/stellar-sdk")
/**
 * @jest-environment node
 */
import { addTrustline } from "../../actions/addTrustline"
import { createFundedAccount, issueAsset, testnetServer, testRuntime } from "./helpers"

jest.setTimeout(120000)

describe("Integration: Trustline", () => {
  const server = testnetServer()

  it("adds a trustline and holds an issued test asset", async () => {
    const issuer = await createFundedAccount()
    const holder = await createFundedAccount()
    const asset = { code: "TS596", issuer: issuer.publicKey() }

    const result = await addTrustline(testRuntime(holder), { asset })
    expect(result.status).toBe("success")
    expect(result.hash).toMatch(/^[0-9a-f]{64}$/)

    await issueAsset(issuer, holder.publicKey(), asset.code, "10")

    const account = await server.loadAccount(holder.publicKey())
    const line = account.balances.find(
      b => "asset_code" in b && b.asset_code === asset.code && b.asset_issuer === asset.issuer
    )
    expect(line).toBeDefined()
    expect(parseFloat(line ? line.balance : "0")).toBeCloseTo(10, 5)
  })
})
