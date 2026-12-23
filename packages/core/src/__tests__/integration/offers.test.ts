jest.unmock("@stellar/stellar-sdk")
/**
 * @jest-environment node
 */
import { addTrustline } from "../../actions/addTrustline"
import { cancelOffer, createOffer } from "../../actions/manageOffer"
import { createFundedAccount, issueAsset, testnetServer, testRuntime } from "./helpers"

jest.setTimeout(180000)

describe("Integration: Offers", () => {
  const server = testnetServer()

  it("creates and cancels an offer on testnet", async () => {
    const issuer = await createFundedAccount()
    const seller = await createFundedAccount()
    const asset = { code: "TSOFFER", issuer: issuer.publicKey() }

    await addTrustline(testRuntime(seller), { asset })
    await issueAsset(issuer, seller.publicKey(), asset.code, "10")

    const created = await createOffer(testRuntime(seller), {
      selling: asset,
      buying: "XLM",
      amount: "5",
      price: { n: 1, d: 1 },
      side: "sell",
    })
    expect(created.status).toBe("success")
    expect(created.hash).toMatch(/^[0-9a-f]{64}$/)

    const offers = await server.offers().forAccount(seller.publicKey()).call()
    const offer = offers.records.find(
      o =>
        o.selling.asset_type !== "native" &&
        o.selling.asset_code === asset.code &&
        o.selling.asset_issuer === asset.issuer &&
        o.buying.asset_type === "native"
    )
    expect(offer).toBeDefined()

    const cancelled = await cancelOffer(testRuntime(seller), String(offer!.id))
    expect(cancelled.status).toBe("success")

    await expect(server.offers().offer(String(offer!.id)).call()).rejects.toMatchObject({
      response: { status: 404 },
    })
  })
})
