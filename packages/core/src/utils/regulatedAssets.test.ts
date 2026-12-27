import { Horizon } from "@stellar/stellar-sdk"
import { assertCanSendAsset, parseHorizonBalance } from "./index"

const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
const USDC = { code: "USDC", issuer: ISSUER }

function trustline(flags: {
  is_authorized?: boolean
  is_authorized_to_maintain_liabilities?: boolean
  is_clawback_enabled?: boolean
}): Horizon.HorizonApi.BalanceLine {
  return {
    asset_type: "credit_alphanum4",
    asset_code: "USDC",
    asset_issuer: ISSUER,
    balance: "10.0000000",
    limit: "1000.0000000",
    buying_liabilities: "0.0000000",
    selling_liabilities: "0.0000000",
    last_modified_ledger: 1,
    ...flags,
  } as Horizon.HorizonApi.BalanceLine
}

describe("trustline authorization on balances (#743)", () => {
  it.each([
    [
      "authorized",
      { is_authorized: true, is_authorized_to_maintain_liabilities: false },
      true,
      false,
    ],
    [
      "frozen",
      { is_authorized: false, is_authorized_to_maintain_liabilities: false },
      false,
      false,
    ],
    [
      "authorized to maintain liabilities",
      { is_authorized: false, is_authorized_to_maintain_liabilities: true },
      false,
      true,
    ],
  ])("maps a %s trustline", (_state, flags, authorized, maintain) => {
    const balance = parseHorizonBalance(trustline({ ...flags, is_clawback_enabled: true }))
    expect(balance).toMatchObject({
      asset: USDC,
      balance: "10.0000000",
      authorized,
      authorizedToMaintainLiabilities: maintain,
      clawbackEnabled: true,
    })
  })

  it("leaves the fields out when Horizon does not send them, and for XLM and pool shares", () => {
    const issued = parseHorizonBalance(trustline({}))
    expect(issued).not.toHaveProperty("authorized")
    expect(issued).not.toHaveProperty("clawbackEnabled")
    const native = parseHorizonBalance({
      asset_type: "native",
      balance: "5",
    } as Horizon.HorizonApi.BalanceLine)
    expect(native).toEqual({ asset: "XLM", balance: "5" })
  })
})

describe("assertCanSendAsset (#743)", () => {
  it("refuses a frozen trustline and one that may only maintain liabilities", () => {
    for (const flags of [
      { is_authorized: false, is_authorized_to_maintain_liabilities: false },
      { is_authorized: false, is_authorized_to_maintain_liabilities: true },
    ]) {
      expect(() => assertCanSendAsset({ balances: [trustline(flags)] }, USDC)).toThrow(
        expect.objectContaining({ code: "AUTHORIZATION_REQUIRED" })
      )
    }
  })

  it("lets an authorized trustline, XLM, an unknown state and a missing trustline through", () => {
    expect(() =>
      assertCanSendAsset({ balances: [trustline({ is_authorized: true })] }, USDC)
    ).not.toThrow()
    expect(() => assertCanSendAsset({ balances: [trustline({})] }, USDC)).not.toThrow()
    expect(() => assertCanSendAsset({ balances: [] }, USDC)).not.toThrow()
    expect(() =>
      assertCanSendAsset({ balances: [trustline({ is_authorized: false })] }, "XLM")
    ).not.toThrow()
  })
})
