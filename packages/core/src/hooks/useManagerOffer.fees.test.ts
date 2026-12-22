import { act, renderHook } from "@testing-library/react"
import { useManageOffer } from "./useManagerOffer"
import type { ManageOfferParams } from "../types"

const createOffer = jest.fn()
const updateOffer = jest.fn()
const cancelOffer = jest.fn()

jest.mock("../actions/manageOffer", () => ({
  createOffer: (...args: unknown[]) => createOffer(...args),
  updateOffer: (...args: unknown[]) => updateOffer(...args),
  cancelOffer: (...args: unknown[]) => cancelOffer(...args),
}))
jest.mock("../context/StellarProvider", () => ({
  useStellarContext: () => ({
    network: "testnet",
    networkConfig: { network: "testnet", horizonUrl: "https://horizon-testnet.stellar.org" },
    wallet: { connected: true, address: "GABC", wallet: "freighter", walletNetwork: "testnet" },
    queryStore: { invalidate: jest.fn() },
  }),
}))

const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" }
const params: ManageOfferParams = {
  selling: "XLM",
  buying: USDC,
  amount: "10",
  price: "0.25",
}

test("create, update and cancel pass fee options through to the actions", async () => {
  const outcome = { hash: "ok", status: "success" }
  createOffer.mockResolvedValue(outcome)
  updateOffer.mockResolvedValue(outcome)
  cancelOffer.mockResolvedValue(outcome)
  const { result } = renderHook(() => useManageOffer())

  await act(async () => {
    await result.current.createOffer({ ...params, fee: "12345" })
    await result.current.updateOffer("42", { ...params, feeMultiplier: 3 })
    await result.current.cancelOffer("42", { fee: "500" })
  })

  expect(createOffer).toHaveBeenCalledWith(expect.anything(), { ...params, fee: "12345" })
  expect(updateOffer).toHaveBeenCalledWith(expect.anything(), "42", {
    ...params,
    feeMultiplier: 3,
  })
  expect(cancelOffer).toHaveBeenCalledWith(expect.anything(), "42", { fee: "500" })
  expect(result.current.result).toEqual(outcome)
})
