import { Networks } from "@stellar/stellar-sdk"
import { getHorizonServer } from "../utils"
import { getWalletAdapter } from "../wallets"
import { sendPayment, type SendPaymentRuntime } from "./sendPayment"

jest.mock("../utils", () => ({
  ...jest.requireActual("../utils"),
  canSignTransactions: () => true,
  getHorizonServer: jest.fn(),
}))
jest.mock("../wallets", () => ({
  ...jest.requireActual("../wallets"),
  getWalletAdapter: jest.fn(),
}))

const SENDER = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const RECIPIENT = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
const signTransaction = jest.fn()
const submitTransaction = jest.fn()

function runtime(): SendPaymentRuntime {
  return {
    network: "testnet",
    networkConfig: {
      network: "testnet",
      networkPassphrase: Networks.TESTNET,
      horizonUrl: "https://horizon-testnet.stellar.org",
    },
    wallet: {
      connected: true,
      connecting: false,
      address: SENDER,
      network: "testnet",
      wallet: "freighter",
      walletName: "Freighter",
      error: null,
      walletNetwork: "testnet",
      walletNetworkPassphrase: Networks.TESTNET,
    },
    queryStore: { invalidate: jest.fn() },
  } as unknown as SendPaymentRuntime
}

function accountWithTrustline(isAuthorized: boolean) {
  return {
    accountId: () => SENDER,
    sequenceNumber: () => "1",
    incrementSequenceNumber: () => undefined,
    balances: [
      { asset_type: "native", balance: "100" },
      {
        asset_type: "credit_alphanum4",
        asset_code: "USDC",
        asset_issuer: ISSUER,
        balance: "50",
        is_authorized: isAuthorized,
        is_authorized_to_maintain_liabilities: false,
      },
    ],
  }
}

beforeEach(() => {
  signTransaction.mockReset()
  submitTransaction.mockReset()
  ;(getWalletAdapter as jest.Mock).mockReturnValue({ signTransaction })
})

test("a payment from a frozen trustline fails with AUTHORIZATION_REQUIRED before signing (#743)", async () => {
  ;(getHorizonServer as jest.Mock).mockReturnValue({
    loadAccount: jest.fn().mockResolvedValue(accountWithTrustline(false)),
    fetchBaseFee: jest.fn().mockResolvedValue(100),
    submitTransaction,
  })

  const error = await sendPayment(runtime(), {
    to: RECIPIENT,
    asset: { code: "USDC", issuer: ISSUER },
    amount: "1",
  }).catch(caught => caught)

  expect(error).toMatchObject({ code: "AUTHORIZATION_REQUIRED" })
  expect(error.message).toContain("frozen")
  expect(signTransaction).not.toHaveBeenCalled()
  expect(submitTransaction).not.toHaveBeenCalled()
})

test("an XLM payment from the same account is not blocked by the frozen trustline", async () => {
  ;(getHorizonServer as jest.Mock).mockReturnValue({
    loadAccount: jest.fn().mockResolvedValue(accountWithTrustline(false)),
    fetchBaseFee: jest.fn().mockResolvedValue(100),
    submitTransaction,
  })
  signTransaction.mockRejectedValue(new Error("stop after the check"))

  await sendPayment(runtime(), { to: RECIPIENT, asset: "XLM", amount: "1" }).catch(() => null)
  expect(signTransaction).toHaveBeenCalled()
})
