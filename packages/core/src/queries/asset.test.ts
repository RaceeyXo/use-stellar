import type { NetworkConfig } from "../types"
import { fetchAsset } from "./asset"
import { horizonError, NOT_FOUND } from "../__tests__/fixtures/horizon-errors"
import { StellarError } from "../errors"

const MOCK_CALL = jest.fn()
const MOCK_SERVER = {
  assets: () => ({
    forCode: () => ({
      forIssuer: () => ({
        call: MOCK_CALL,
      }),
    }),
  }),
}

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  getHorizonServer: () => MOCK_SERVER,
}))

describe("queries/asset", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  const mockConfig = {
    horizonUrl: "https://horizon-testnet.stellar.org",
    networkPassphrase: "Test SDF Network ; September 2015",
  } as unknown as NetworkConfig

  it("returns asset info when found", async () => {
    MOCK_CALL.mockResolvedValueOnce({
      records: [
        {
          asset_code: "USDC",
          asset_issuer: "G123",
          amount: "1000",
          num_accounts: 10,
          home_domain: "stellar.org",
          flags: { auth_required: false, auth_revocable: false, auth_immutable: true },
        },
      ],
    })

    const res = await fetchAsset(mockConfig, { code: "USDC", issuer: "G123" })
    expect(res.code).toBe("USDC")
    expect(res.supply).toBe("1000")
  })

  it("reports whether the issuer can claw the asset back (#743)", async () => {
    MOCK_CALL.mockResolvedValueOnce({
      records: [
        {
          asset_code: "MGUSD",
          asset_issuer: "G123",
          flags: {
            auth_required: true,
            auth_revocable: true,
            auth_immutable: false,
            auth_clawback_enabled: true,
          },
        },
      ],
    })
    const regulated = await fetchAsset(mockConfig, { code: "MGUSD", issuer: "G123" })
    expect(regulated.flags).toEqual({
      authRequired: true,
      authRevocable: true,
      authImmutable: false,
      authClawbackEnabled: true,
    })

    // An older Horizon that leaves the flag out reads as no clawback.
    MOCK_CALL.mockResolvedValueOnce({
      records: [
        {
          asset_code: "USDC",
          asset_issuer: "G123",
          flags: { auth_required: false, auth_revocable: false, auth_immutable: true },
        },
      ],
    })
    const plain = await fetchAsset(mockConfig, { code: "USDC", issuer: "G123" })
    expect(plain.flags.authClawbackEnabled).toBe(false)
  })

  it("adds up supply and holders from the fields current Horizon returns", async () => {
    MOCK_CALL.mockResolvedValueOnce({
      records: [
        {
          asset_code: "USDC",
          asset_issuer: "G123",
          accounts: { authorized: 7, authorized_to_maintain_liabilities: 2, unauthorized: 1 },
          balances: {
            authorized: "100.5000000",
            authorized_to_maintain_liabilities: "0.0000001",
            unauthorized: "2",
          },
          claimable_balances_amount: "10.0000000",
          liquidity_pools_amount: "0.4999999",
          contracts_amount: "1.0000000",
          flags: { auth_required: true, auth_revocable: false, auth_immutable: false },
        },
      ],
    })

    const res = await fetchAsset(mockConfig, { code: "USDC", issuer: "G123" })
    // Exact decimal arithmetic: no floating-point drift.
    expect(res.supply).toBe("114.0000000")
    expect(res.numAccounts).toBe(10)
    expect(res.flags.authRequired).toBe(true)
  })

  it("throws ASSET_NOT_FOUND if empty records", async () => {
    MOCK_CALL.mockResolvedValueOnce({ records: [] })
    const promise = fetchAsset(mockConfig, { code: "USDC", issuer: "G123" })
    await expect(promise).rejects.toThrow(StellarError)
    await expect(promise).rejects.toHaveProperty("code", "ASSET_NOT_FOUND")
  })

  it("throws mapped StellarError on network failure", async () => {
    MOCK_CALL.mockRejectedValueOnce(horizonError(NOT_FOUND))
    await expect(fetchAsset(mockConfig, { code: "USDC", issuer: "G123" })).rejects.toThrow(
      StellarError
    )
  })

  it("throws abort error if aborted", async () => {
    MOCK_CALL.mockRejectedValueOnce(new Error("Network Error"))
    const controller = new AbortController()
    controller.abort()
    await expect(
      fetchAsset(mockConfig, { code: "USDC", issuer: "G123" }, { signal: controller.signal })
    ).rejects.toThrow("Network Error")
  })
})
