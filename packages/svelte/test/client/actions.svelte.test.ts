/**
 * The write APIs run the real core actions here: only Horizon and the wallet
 * are scripted. So each state below is what an app would actually see, and
 * invalidation is core's own, reaching a query mounted under the context.
 */
import { Account, Horizon, Keypair } from "@stellar/stellar-sdk"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { accountKey, onlineManager, type PathPaymentOptions } from "use-stellar/core"
import { createQuery } from "../../src/internal/createQuery.svelte.js"
import {
  useAddTrustline,
  usePathPayment,
  useSendPayment,
  type StellarRuntime,
} from "../../src/index.js"
import { TESTNET_ACCOUNT, registerTestWallet, settle, withContext } from "../helpers.js"

const WALLET = "svelte-actions-test"
const RECIPIENT = Keypair.random().publicKey()
const ISSUER = Keypair.random().publicKey()
const PAYMENT = { to: RECIPIENT, amount: "10", asset: "XLM" } as const
const HASH = "a".repeat(64)

/** A Horizon error response, as the SDK throws it. */
function horizonError(status: number) {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data: { status } },
  })
}

let submit: ReturnType<typeof vi.fn>

beforeEach(() => {
  registerTestWallet(WALLET)
  vi.spyOn(Horizon.Server.prototype, "loadAccount").mockImplementation(
    async address => new Account(address, "100") as unknown as Horizon.AccountResponse
  )
  vi.spyOn(Horizon.Server.prototype, "fetchBaseFee").mockResolvedValue(100)
  submit = vi.fn(async () => ({ successful: true, hash: HASH }))
  vi.spyOn(Horizon.Server.prototype, "submitTransaction").mockImplementation(
    submit as unknown as Horizon.Server["submitTransaction"]
  )
})

afterEach(() => {
  document.body.innerHTML = ""
})

/** Mounts `setup` under a context with the test wallet connected. */
async function connected<T>(setup: () => T): Promise<{
  runtime: StellarRuntime
  value: T
  destroy: () => void
}> {
  const mounted = withContext(setup)
  await mounted.runtime.connect(WALLET)
  await settle()
  expect(mounted.runtime.wallet.address).toBe(TESTNET_ACCOUNT)
  return mounted
}

describe("useSendPayment", () => {
  it("success: leaves the result and no error", async () => {
    const { value: payment, destroy } = await connected(() => useSendPayment())
    const pending = payment.send(PAYMENT)
    expect(payment.loading).toBe(true)

    await expect(pending).resolves.toEqual({ hash: HASH, status: "success" })
    expect(payment.loading).toBe(false)
    expect(payment.result).toEqual({ hash: HASH, status: "success" })
    expect(payment.error).toBeNull()
    destroy()
  })

  it("success: invalidates both accounts, so a mounted account query refetches", async () => {
    const accountFetches = vi.fn(async () => ({ id: TESTNET_ACCOUNT }))
    const { runtime, value: payment, destroy } = await connected(() => useSendPayment())
    // A query on the sender's account, under the same context.
    const account = withContext(
      () =>
        createQuery({
          store: runtime.queryStore,
          queryKey: () => accountKey(runtime.networkConfig.horizonUrl, "testnet", TESTNET_ACCOUNT),
          queryFn: accountFetches,
        }),
      runtime
    )
    await settle()
    expect(accountFetches).toHaveBeenCalledTimes(1)
    const invalidate = vi.spyOn(runtime.queryStore, "invalidatePrefix")

    await payment.send(PAYMENT)
    await settle()

    const prefixes = invalidate.mock.calls.map(call => call[0])
    expect(prefixes).toContainEqual([
      "account",
      runtime.networkConfig.horizonUrl,
      "testnet",
      TESTNET_ACCOUNT,
    ])
    expect(prefixes).toContainEqual([
      "account",
      runtime.networkConfig.horizonUrl,
      "testnet",
      RECIPIENT,
    ])
    expect(accountFetches).toHaveBeenCalledTimes(2)
    account.destroy()
    destroy()
  })

  it("rejection in the wallet: WALLET_REQUEST_REJECTED on error, no result", async () => {
    registerTestWallet(WALLET, {
      signTransaction: async () => {
        throw new Error("User rejected the request")
      },
    })
    const { value: payment, destroy } = await connected(() => useSendPayment())

    await expect(payment.send(PAYMENT)).rejects.toMatchObject({ code: "WALLET_REQUEST_REJECTED" })
    expect(payment.error?.code).toBe("WALLET_REQUEST_REJECTED")
    expect(payment.result).toBeNull()
    expect(payment.loading).toBe(false)
    expect(submit).not.toHaveBeenCalled()
    destroy()
  })

  it("TX_TIMEOUT: leaves a pending result with the hash to poll", async () => {
    submit.mockRejectedValue(horizonError(504))
    const { value: payment, destroy } = await connected(() => useSendPayment())

    await expect(payment.send(PAYMENT)).rejects.toMatchObject({ code: "TX_TIMEOUT" })
    expect(payment.error?.code).toBe("TX_TIMEOUT")
    expect(payment.result).toEqual({
      hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      status: "pending",
    })
    destroy()
  })

  it("submission failure: leaves a failed result and the mapped error", async () => {
    submit.mockResolvedValue({
      successful: false,
      hash: HASH,
      extras: { result_codes: { transaction: "tx_failed", operations: ["op_underfunded"] } },
    })
    const { value: payment, destroy } = await connected(() => useSendPayment())

    await expect(payment.send(PAYMENT)).rejects.toMatchObject({ code: "INSUFFICIENT_BALANCE" })
    expect(payment.result).toEqual({ hash: HASH, status: "failed" })
    expect(payment.error?.code).toBe("INSUFFICIENT_BALANCE")
    destroy()
  })

  it("offline: NETWORK_ERROR on error, nothing built or sent", async () => {
    vi.spyOn(onlineManager, "isOnline").mockReturnValue(false)
    const { value: payment, destroy } = await connected(() => useSendPayment())

    await expect(payment.send(PAYMENT)).rejects.toMatchObject({ code: "NETWORK_ERROR" })
    expect(payment.error?.code).toBe("NETWORK_ERROR")
    expect(Horizon.Server.prototype.loadAccount).not.toHaveBeenCalled()
    destroy()
  })

  it("preflight: a disconnected wallet rejects and leaves earlier state alone", async () => {
    const { value: payment, runtime, destroy } = await connected(() => useSendPayment())
    await payment.send(PAYMENT)
    runtime.disconnect()

    await expect(payment.send(PAYMENT)).rejects.toMatchObject({ code: "WALLET_NOT_CONNECTED" })
    expect(payment.result).toEqual({ hash: HASH, status: "success" })
    expect(payment.error).toBeNull()
    destroy()
  })

  it("reset clears state and ignores the call still in flight", async () => {
    let release!: () => void
    submit.mockImplementation(
      () =>
        new Promise(resolve => {
          release = () => resolve({ successful: true, hash: HASH })
        })
    )
    const { value: payment, destroy } = await connected(() => useSendPayment())
    const pending = payment.send(PAYMENT)
    await settle()
    payment.reset()
    expect(payment.loading).toBe(false)

    release()
    await pending
    expect(payment.result).toBeNull()
    destroy()
  })

  it("ignores a result that lands after the component is destroyed", async () => {
    let release!: () => void
    submit.mockImplementation(
      () =>
        new Promise(resolve => {
          release = () => resolve({ successful: true, hash: HASH })
        })
    )
    const { value: payment, destroy } = await connected(() => useSendPayment())
    const pending = payment.send(PAYMENT)
    await settle()
    destroy()

    release()
    await pending
    expect(payment.result).toBeNull()
    expect(payment.loading).toBe(true)
  })
})

describe("useAddTrustline", () => {
  const TRUSTLINE = { asset: { code: "USDC", issuer: ISSUER } }

  it("success, then TX_TIMEOUT leaves a pending result", async () => {
    const { value: trust, destroy } = await connected(() => useAddTrustline())
    await expect(trust.addTrustline(TRUSTLINE)).resolves.toMatchObject({
      hash: HASH,
      status: "success",
    })
    expect(trust.result?.status).toBe("success")

    submit.mockRejectedValue(horizonError(504))
    await expect(trust.addTrustline(TRUSTLINE)).rejects.toMatchObject({ code: "TX_TIMEOUT" })
    expect(trust.result?.status).toBe("pending")
    destroy()
  })

  it("invalidates the account on success", async () => {
    const { runtime, value: trust, destroy } = await connected(() => useAddTrustline())
    const invalidate = vi.spyOn(runtime.queryStore, "invalidatePrefix")
    await trust.addTrustline(TRUSTLINE)
    expect(invalidate.mock.calls.map(call => call[0])).toContainEqual([
      "account",
      runtime.networkConfig.horizonUrl,
      "testnet",
      TESTNET_ACCOUNT,
    ])
    destroy()
  })
})

describe("usePathPayment", () => {
  const PATH: PathPaymentOptions = {
    mode: "strictSend",
    sendAsset: "XLM",
    sendAmount: "10",
    destination: RECIPIENT,
    destAsset: "XLM",
    destMin: "9",
  }

  it("success, and a rejected signature leaves the error without a result", async () => {
    const { value: path, destroy } = await connected(() => usePathPayment())
    await expect(path.pathPayment(PATH)).resolves.toMatchObject({ status: "success" })
    expect(path.result?.status).toBe("success")

    registerTestWallet(WALLET, {
      signTransaction: async () => {
        throw new Error("User rejected the request")
      },
    })
    await expect(path.pathPayment(PATH)).rejects.toMatchObject({
      code: "WALLET_REQUEST_REJECTED",
    })
    expect(path.error?.code).toBe("WALLET_REQUEST_REJECTED")
    expect(path.result).toBeNull()
    destroy()
  })
})
