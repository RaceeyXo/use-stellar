jest.unmock("@stellar/stellar-sdk")
/**
 * @jest-environment node
 */
import { addTrustline } from "../../actions/addTrustline"
import { pathPayment } from "../../actions/pathPayment"
import { createFundedAccount, issueAsset, testnetServer, testRuntime } from "./helpers"

jest.setTimeout(180000)

describe("Integration: Path payment", () => {
  const server = testnetServer()

  it("sends an issued test asset to a trusting destination", async () => {
    const issuer = await createFundedAccount()
    const sender = await createFundedAccount()
    const destination = await createFundedAccount()
    const asset = { code: "TSPATH", issuer: issuer.publicKey() }

    await addTrustline(testRuntime(sender), { asset })
    await addTrustline(testRuntime(destination), { asset })
    await issueAsset(issuer, sender.publicKey(), asset.code, "20")

    const result = await pathPayment(testRuntime(sender), {
      mode: "strictSend",
      destination: destination.publicKey(),
      sendAsset: asset,
      sendAmount: "5",
      destAsset: asset,
      destMin: "4.9",
      path: [],
    })
    expect(result.status).toBe("success")
    expect(result.hash).toMatch(/^[0-9a-f]{64}$/)

    const account = await server.loadAccount(destination.publicKey())
    const line = account.balances.find(
      b => "asset_code" in b && b.asset_code === asset.code && b.asset_issuer === asset.issuer
    )
    expect(line).toBeDefined()
    expect(parseFloat(line ? line.balance : "0")).toBeCloseTo(5, 5)
  })
})
