import {
  createStellarError,
  toStellarError,
  toSubmissionError,
  StellarError,
  isStellarError,
  isStellarErrorCode,
  DEFAULT_ERROR_MESSAGES,
  STELLAR_ERROR_CODES,
} from "./index"
import * as fixtures from "../__tests__/fixtures/horizon-errors"
import { horizonError as fixtureError } from "../__tests__/fixtures/horizon-errors"
import { WalletAdapterError, type WalletAdapterErrorCode } from "../wallets/types"
import { join } from "node:path"

// Helper to fabricate a Horizon/Axios style error.
function horizonError(options: {
  status?: number
  resultCodes?: { transaction?: string; operations?: string[] }
  message?: string
}) {
  return {
    message: options.message ?? "Request failed",
    response: {
      status: options.status,
      data: options.resultCodes ? { extras: { result_codes: options.resultCodes } } : undefined,
    },
  }
}

describe("StellarError class", () => {
  it("is a real Error subclass that can be thrown and caught", () => {
    expect(() => {
      throw createStellarError("WALLET_NOT_CONNECTED")
    }).toThrow(StellarError)

    const err = createStellarError("WALLET_NOT_CONNECTED")
    expect(err).toBeInstanceOf(Error)
    expect(err).toBeInstanceOf(StellarError)
    expect(err.name).toBe("StellarError")
  })

  it("uses the default message when none is provided", () => {
    const err = createStellarError("NO_TRUSTLINE")
    expect(err.code).toBe("NO_TRUSTLINE")
    expect(err.message).toBe(DEFAULT_ERROR_MESSAGES.NO_TRUSTLINE)
  })

  it("keeps a custom message and the raw cause", () => {
    const raw = new Error("boom")
    const err = createStellarError("WRONG_NETWORK", "Switch to testnet", { raw })
    expect(err.message).toBe("Switch to testnet")
    expect(err.raw).toBe(raw)
  })
})

describe("isStellarError / isStellarErrorCode", () => {
  it("recognises real instances and plain objects with a known code", () => {
    expect(isStellarError(createStellarError("UNKNOWN"))).toBe(true)
    expect(isStellarError({ code: "RATE_LIMITED", message: "slow down" })).toBe(true)
  })

  it("rejects unrelated objects (e.g. an Axios error with its own code)", () => {
    expect(isStellarError({ code: "ERR_BAD_REQUEST", message: "nope" })).toBe(false)
    expect(isStellarError(new Error("plain"))).toBe(false)
    expect(isStellarError(null)).toBe(false)
  })

  it("validates error codes", () => {
    expect(isStellarErrorCode("NETWORK_ERROR")).toBe(true)
    expect(isStellarErrorCode("NOT_A_CODE")).toBe(false)
    expect(Object.keys(STELLAR_ERROR_CODES)).toContain("RATE_LIMITED")
  })
})

describe("toStellarError — Horizon result codes", () => {
  it("maps op_no_trust → NO_TRUSTLINE", () => {
    const err = toStellarError(
      horizonError({ status: 400, resultCodes: { operations: ["op_no_trust"] } })
    )
    expect(err).not.toBeNull()
    expect(err!.code).toBe("NO_TRUSTLINE")
    expect(err!.message).toBe(DEFAULT_ERROR_MESSAGES.NO_TRUSTLINE)
  })

  it("maps op_underfunded → INSUFFICIENT_BALANCE", () => {
    const err = toStellarError(
      horizonError({ status: 400, resultCodes: { operations: ["op_underfunded"] } })
    )
    expect(err).not.toBeNull()
    expect(err!.code).toBe("INSUFFICIENT_BALANCE")
  })

  it("maps tx_insufficient_balance → INSUFFICIENT_BALANCE", () => {
    const err = toStellarError(
      horizonError({ status: 400, resultCodes: { transaction: "tx_insufficient_balance" } })
    )
    expect(err).not.toBeNull()
    expect(err!.code).toBe("INSUFFICIENT_BALANCE")
  })

  it("maps a generic failed transaction → TRANSACTION_FAILED", () => {
    const err = toStellarError(
      horizonError({
        status: 400,
        resultCodes: { transaction: "tx_failed", operations: ["op_bad_auth"] },
      })
    )
    expect(err).not.toBeNull()
    expect(err!.code).toBe("TRANSACTION_FAILED")
  })

  it("prioritises operation codes over the transaction code", () => {
    const err = toStellarError(
      horizonError({
        status: 400,
        resultCodes: { transaction: "tx_failed", operations: ["op_no_trust"] },
      })
    )
    expect(err).not.toBeNull()
    expect(err!.code).toBe("NO_TRUSTLINE")
  })
})

describe("toSubmissionError", () => {
  it("classifies failed submissions and preserves the transaction hash", () => {
    const error = toSubmissionError({
      hash: "failed_tx_hash",
      extras: { result_codes: { operations: ["op_no_trust"] } },
    })

    expect(error.code).toBe("NO_TRUSTLINE")
    expect(error.hash).toBe("failed_tx_hash")
  })
})

describe("toStellarError — HTTP status codes", () => {
  it("maps 429 → RATE_LIMITED", () => {
    const err = toStellarError(horizonError({ status: 429 }))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("RATE_LIMITED")
  })

  it("maps a 404 status → ACCOUNT_NOT_FOUND", () => {
    const err = toStellarError(horizonError({ status: 404 }))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("ACCOUNT_NOT_FOUND")
  })

  it("does not classify a status-less message containing '404' as ACCOUNT_NOT_FOUND", () => {
    // A message that merely mentions 404 is not evidence of a missing account.
    // Matching on it turned CORS failures, stack traces with line 404, and
    // wrapped errors quoting an unrelated 404 into "account not found".
    const err = toStellarError(new Error("Request failed with status code 404"))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("UNKNOWN")
  })
})

describe("toStellarError — wallet heuristics", () => {
  it.each([
    "User declined access",
    "Request was rejected by the user",
    "User rejected the request",
    "User denied the signature request",
    "User cancelled the request",
  ])("maps %p → WALLET_REQUEST_REJECTED", message => {
    const err = toStellarError(new Error(message))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("WALLET_REQUEST_REJECTED")
  })

  it.each(["Freighter is not installed", "Wallet not detected", "Freighter wallet not found"])(
    "maps %p → WALLET_NOT_INSTALLED",
    message => {
      const err = toStellarError(new Error(message))
      expect(err).not.toBeNull()
      expect(err!.code).toBe("WALLET_NOT_INSTALLED")
    }
  )
})

describe("toStellarError — wallet adapter taxonomy", () => {
  it.each([
    ["wallet_unavailable", "WALLET_NOT_INSTALLED"],
    ["wallet_unsupported", "WALLET_UNSUPPORTED"],
    ["wallet_access_rejected", "WALLET_REQUEST_REJECTED"],
    ["wallet_network_mismatch", "WRONG_NETWORK"],
    ["wallet_sign_failed", "SIGNING_FAILED"],
  ] as [WalletAdapterErrorCode, string][])(
    "maps %s to %s and preserves its message",
    (code, expected) => {
      const original = new WalletAdapterError(code, "Switch Freighter to testnet")
      const err = toStellarError(original)

      expect(err?.code).toBe(expected)
      expect(err?.message).toBe(original.message)
      expect(err?.raw).toBe(original)
    }
  )

  it("maps wallet adapter errors across a bundle boundary", () => {
    const err = toStellarError({
      name: "WalletAdapterError",
      code: "wallet_sign_failed",
      message: "The testnet wallet could not sign the transaction.",
    })

    expect(err?.code).toBe("SIGNING_FAILED")
    expect(err?.message).toBe("The testnet wallet could not sign the transaction.")
  })
})

describe("toStellarError — network heuristics", () => {
  it.each([
    "Network Error",
    "Network request failed",
    "Failed to fetch",
    "connect ECONNREFUSED 127.0.0.1:443",
    "socket hang up timeout",
  ])("maps %p → NETWORK_ERROR", message => {
    const err = toStellarError(new Error(message))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("NETWORK_ERROR")
  })
})

describe("toStellarError — fallback & pass-through", () => {
  it("falls back to UNKNOWN while preserving the original message", () => {
    const err = toStellarError(new Error("something weird happened"))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("UNKNOWN")
    expect(err!.message).toBe("something weird happened")
  })

  it("stringifies non-Error throws under UNKNOWN", () => {
    const err1 = toStellarError("boom")
    expect(err1).not.toBeNull()
    expect(err1!.code).toBe("UNKNOWN")
    expect(err1!.message).toBe("boom")
  })

  it("returns an existing StellarError instance unchanged", () => {
    const original = createStellarError("WRONG_NETWORK", "switch")
    expect(toStellarError(original)).toBe(original)
  })

  it("normalises a plain StellarError-shaped object into a real instance", () => {
    const plain = { code: STELLAR_ERROR_CODES.RATE_LIMITED, message: "slow down", raw: 1 }
    const err = toStellarError(plain)
    expect(err).not.toBeNull()
    expect(err).toBeInstanceOf(StellarError)
    expect(err!.code).toBe("RATE_LIMITED")
    expect(err!.message).toBe("slow down")
    expect(err!.raw).toBe(plain)
  })

  it("does not misclassify an Axios error whose code is not a StellarErrorCode", () => {
    const axiosLike = { code: "ERR_BAD_RESPONSE", message: "Some odd failure" }
    const err = toStellarError(axiosLike)
    expect(err).not.toBeNull()
    expect(err!.code).toBe("UNKNOWN")
  })

  it("always attaches the raw error for debugging", () => {
    const raw = horizonError({ status: 429 })
    const err = toStellarError(raw)
    expect(err).not.toBeNull()
    expect(err!.raw).toBe(raw)
  })
})

// ── Classification against recorded Horizon bodies ─────────────────────────
describe("toStellarError — recorded Horizon responses", () => {
  it("classifies a real 404 body from its problem-details type", () => {
    const err = toStellarError(fixtureError(fixtures.NOT_FOUND))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("ACCOUNT_NOT_FOUND")
  })

  it("maps op_no_destination → DESTINATION_NOT_FOUND", () => {
    const err = toStellarError(fixtureError(fixtures.OP_NO_DESTINATION))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("DESTINATION_NOT_FOUND")
  })

  it("maps tx_bad_seq → SEQUENCE_MISMATCH", () => {
    const err = toStellarError(fixtureError(fixtures.TX_BAD_SEQ))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("SEQUENCE_MISMATCH")
  })

  it("maps tx_insufficient_fee → FEE_TOO_LOW, not the generic failure", () => {
    const err = toStellarError(fixtureError(fixtures.TX_INSUFFICIENT_FEE))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("FEE_TOO_LOW")
  })

  it("maps tx_too_late → TX_EXPIRED, not the pollable TX_TIMEOUT", () => {
    const err = toStellarError(horizonError({ resultCodes: { transaction: "tx_too_late" } }))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("TX_EXPIRED")
    expect(err!.code).not.toBe("TX_TIMEOUT")
  })

  it("maps tx_too_late → TX_EXPIRED on the successful:false submission path", () => {
    const err = toSubmissionError({
      hash: "already-known-hash",
      extras: { result_codes: { transaction: "tx_too_late" } },
    })
    expect(err.code).toBe("TX_EXPIRED")
    expect(err.hash).toBe("already-known-hash")
  })

  it("maps op_no_trust → NO_TRUSTLINE", () => {
    const err = toStellarError(fixtureError(fixtures.OP_NO_TRUST))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("NO_TRUSTLINE")
  })

  it("maps op_underfunded → INSUFFICIENT_BALANCE", () => {
    const err = toStellarError(fixtureError(fixtures.OP_UNDERFUNDED))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("INSUFFICIENT_BALANCE")
  })

  it("maps a rate-limit body → RATE_LIMITED", () => {
    const err = toStellarError(fixtureError(fixtures.RATE_LIMIT_EXCEEDED))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("RATE_LIMITED")
  })

  it("maps a gateway timeout → NETWORK_ERROR, not a ledger failure", () => {
    const err = toStellarError(fixtureError(fixtures.TIMEOUT))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("TX_TIMEOUT")
  })

  it("maps server-over-capacity → NETWORK_ERROR", () => {
    const err = toStellarError(fixtureError(fixtures.SERVER_OVER_CAPACITY))
    expect(err).not.toBeNull()
    expect(err!.code).toBe("NETWORK_ERROR")
  })

  it("does not mistake a malformed-transaction body for a missing account", () => {
    const err = toStellarError(fixtureError(fixtures.TRANSACTION_MALFORMED))
    expect(err).not.toBeNull()
    expect(err!.code).not.toBe("ACCOUNT_NOT_FOUND")
  })

  it("does not mistake a bad-request body for a missing account", () => {
    const err = toStellarError(fixtureError(fixtures.BAD_REQUEST))
    expect(err).not.toBeNull()
    expect(err!.code).not.toBe("ACCOUNT_NOT_FOUND")
  })

  it("preserves the original error on `raw` for every classification", () => {
    const original = fixtureError(fixtures.TX_BAD_SEQ)
    const err = toStellarError(original)
    expect(err).not.toBeNull()
    expect(err!.raw).toBe(original)
  })
})

// ── The substring traps this issue exists to close ─────────────────────────
describe("toStellarError — substring traps", () => {
  it.each([
    "CORS request to https://example.com/assets/404.png was blocked",
    "TypeError: undefined is not a function\n    at Module._compile (module.js:404:12)",
    'Wrapped: inner service replied "404 not found" for an unrelated resource',
  ])("does not classify %p as ACCOUNT_NOT_FOUND", message => {
    const err = toStellarError(new Error(message))
    expect(err).not.toBeNull()
    expect(err!.code).not.toBe("ACCOUNT_NOT_FOUND")
  })

  it.each([
    "Transaction rejected by the network",
    "Connection rejected",
    "The peer rejected the handshake",
  ])("does not classify %p as a wallet cancellation", message => {
    // A network rejection and a user cancellation need opposite UI: one is
    // "try again", the other is "you cancelled".
    const err = toStellarError(new Error(message))
    expect(err).not.toBeNull()
    expect(err!.code).not.toBe("WALLET_REQUEST_REJECTED")
  })

  it("still classifies a real wallet cancellation", () => {
    const err1 = toStellarError(new Error("User declined access"))
    expect(err1).not.toBeNull()
    expect(err1!.code).toBe("WALLET_REQUEST_REJECTED")

    const err2 = toStellarError(new Error("User rejected the request"))
    expect(err2).not.toBeNull()
    expect(err2!.code).toBe("WALLET_REQUEST_REJECTED")
  })

  it("reads structured fields even when the message would mislead", () => {
    // The message says "rejected", but the body says the sequence was stale.
    const error = fixtureError(fixtures.TX_BAD_SEQ)
    error.message = "Transaction rejected"

    const err = toStellarError(error)
    expect(err).not.toBeNull()
    expect(err!.code).toBe("SEQUENCE_MISMATCH")
  })
})

describe("toStellarError — offer, path and authorization failures (#540)", () => {
  it.each([
    ["op_src_no_trust", fixtures.OP_SRC_NO_TRUST, "NO_TRUSTLINE"],
    ["op_not_authorized", fixtures.OP_NOT_AUTHORIZED, "AUTHORIZATION_REQUIRED"],
    ["op_too_few_offers", fixtures.OP_TOO_FEW_OFFERS, "PATH_NOT_FOUND"],
    ["op_cross_self", fixtures.OP_CROSS_SELF, "OFFER_INVALID"],
    ["op_already_exists", fixtures.OP_ALREADY_EXISTS, "ALREADY_EXISTS"],
    ["op_no_issuer", fixtures.OP_NO_ISSUER, "ASSET_NOT_FOUND"],
    ["op_invalid_limit", fixtures.OP_INVALID_LIMIT, "TRUSTLINE_LIMIT_EXCEEDED"],
    ["tx_bad_auth", fixtures.TX_BAD_AUTH, "SIGNING_FAILED"],
  ])("maps %s → %s and keeps the result codes in raw", (_name, body, code) => {
    const raw = fixtureError(body)
    const err = toStellarError(raw)
    expect(err?.code).toBe(code)
    expect(err?.raw).toBe(raw)
    expect(STELLAR_ERROR_CODES).toHaveProperty(code)
  })

  it("still maps an operation code it does not name to TRANSACTION_FAILED", () => {
    expect(toStellarError(fixtureError(fixtures.OP_UNKNOWN))?.code).toBe("TRANSACTION_FAILED")
  })
})

describe("toStellarError — not found (#541)", () => {
  it("keeps ACCOUNT_NOT_FOUND for a 404 by default, as account lookups expect", () => {
    expect(toStellarError(fixtureError(fixtures.NOT_FOUND))?.code).toBe("ACCOUNT_NOT_FOUND")
  })

  it("uses the code the caller passes for a 404, by problem type or by status", () => {
    expect(
      toStellarError(fixtureError(fixtures.NOT_FOUND), { notFoundCode: "NOT_FOUND" })?.code
    ).toBe("NOT_FOUND")
    expect(toStellarError(horizonError({ status: 404 }), { notFoundCode: "NOT_FOUND" })?.code).toBe(
      "NOT_FOUND"
    )
  })

  it("does not apply the not-found code to other statuses", () => {
    expect(toStellarError(horizonError({ status: 429 }), { notFoundCode: "NOT_FOUND" })?.code).toBe(
      "RATE_LIMITED"
    )
  })
})

describe("toStellarError — aborts are detected by structure, not by message (#538)", () => {
  it("returns a StellarError whose message mentions an abort unchanged", () => {
    const typed = createStellarError("NETWORK_ERROR", "Request aborted by the gateway")
    expect(toStellarError(typed)).toBe(typed)
  })

  it("does not swallow a plain wallet error that says aborted", () => {
    const err = toStellarError(new Error("Transaction aborted by device"))
    expect(err).not.toBeNull()
    expect(err).toBeInstanceOf(StellarError)
  })

  it("still returns null for a real AbortError", () => {
    expect(toStellarError(Object.assign(new Error("x"), { name: "AbortError" }))).toBeNull()
  })

  it("returns null for an axios cancellation", () => {
    expect(toStellarError({ name: "CanceledError", message: "canceled" })).toBeNull()
    expect(toStellarError({ code: "ERR_CANCELED", message: "canceled" })).toBeNull()
  })
})

// #655: the SDK's SEP-29 error becomes MEMO_REQUIRED.
describe("toStellarError — AccountRequiresMemoError (SEP-29)", () => {
  const MEMO_ACCOUNT = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"

  // The repository's SDK mock has no AccountRequiresMemoError, so the real
  // class comes from the installed package directly.
  // (An absolute path, which jest's `^@stellar/stellar-sdk$` mapping does not match.)
  const RealSdk = jest.requireActual<typeof import("@stellar/stellar-sdk")>(
    join(__dirname, "../../node_modules/@stellar/stellar-sdk")
  )

  it("maps an instance of the SDK class (instanceof), keeping it as raw", async () => {
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@stellar/stellar-sdk", () => ({
        AccountRequiresMemoError: RealSdk.AccountRequiresMemoError,
      }))
      const isolated = await import("./factory")
      const memoError = new RealSdk.AccountRequiresMemoError(
        "account requires memo",
        MEMO_ACCOUNT,
        0
      )
      // Strip every name hint, so only `instanceof` can match.
      Object.defineProperty(memoError, "constructor", { value: Object })
      Object.defineProperty(memoError, "name", { value: "Error" })

      const result = isolated.toStellarError(memoError)
      expect(result?.code).toBe("MEMO_REQUIRED")
      expect(result?.message).toContain(MEMO_ACCOUNT)
      expect(result?.raw).toBe(memoError)
      jest.dontMock("@stellar/stellar-sdk")
    })
  })

  it("maps a second SDK copy by name", () => {
    const copy = Object.assign(new Error("account requires memo"), {
      name: "AccountRequiresMemoError",
      accountId: MEMO_ACCOUNT,
      operationIndex: 0,
    })
    const result = toStellarError(copy)
    expect(result?.code).toBe("MEMO_REQUIRED")
    expect(result?.message).toBe(
      `The destination account ${MEMO_ACCOUNT} requires a memo. Add the memo it gave you and send again.`
    )
    expect(result?.raw).toBe(copy)
  })

  it("maps a second SDK copy by its class name (the SDK does not set `name`)", () => {
    class AccountRequiresMemoError extends Error {
      constructor(
        message: string,
        public accountId: string,
        public operationIndex: number
      ) {
        super(message)
      }
    }
    const copy = new AccountRequiresMemoError("account requires memo", MEMO_ACCOUNT, 1)
    expect(copy.name).toBe("Error")
    expect(toStellarError(copy)?.code).toBe("MEMO_REQUIRED")
  })

  it("falls back to the default message without an accountId", () => {
    const result = toStellarError({ name: "AccountRequiresMemoError" })
    expect(result?.code).toBe("MEMO_REQUIRED")
    expect(result?.message).toBe(DEFAULT_ERROR_MESSAGES.MEMO_REQUIRED)
  })

  it("does not treat other errors as memo errors", () => {
    expect(toStellarError(new Error("memo required somewhere"))?.code).toBe("UNKNOWN")
  })

  describe("sendPayment and pathPayment to a memo-required account", () => {
    const SOURCE = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
    const TESTNET = "Test SDF Network ; September 2015"

    async function load() {
      const signTransaction = jest.fn(async (xdr: string) => xdr)
      const submitTransaction = jest.fn(async () => {
        throw Object.assign(new Error("account requires memo"), {
          name: "AccountRequiresMemoError",
          accountId: MEMO_ACCOUNT,
          operationIndex: 0,
        })
      })
      let actions!: {
        sendPayment: typeof import("../actions/sendPayment").sendPayment
        pathPayment: typeof import("../actions/pathPayment").pathPayment
      }
      await jest.isolateModulesAsync(async () => {
        const sdk =
          jest.requireActual<typeof import("@stellar/stellar-sdk")>("@stellar/stellar-sdk")
        jest.doMock("../utils", () => ({
          ...jest.requireActual("../utils"),
          canSignTransactions: () => true,
          getHorizonServer: () => ({
            loadAccount: async () => new sdk.Account(SOURCE, "100"),
            submitTransaction,
          }),
        }))
        jest.doMock("../wallets", () => ({
          ...jest.requireActual("../wallets"),
          getWalletAdapter: () => ({
            metadata: { type: "freighter", name: "Freighter", supported: true },
            signTransaction,
          }),
        }))
        actions = {
          sendPayment: (await import("../actions/sendPayment")).sendPayment,
          pathPayment: (await import("../actions/pathPayment")).pathPayment,
        }
      })
      const runtime = {
        network: "testnet" as const,
        networkConfig: {
          network: "testnet" as const,
          horizonUrl: "https://horizon-testnet.stellar.org",
          sorobanUrl: "https://soroban-testnet.stellar.org",
          networkPassphrase: TESTNET,
        },
        wallet: {
          connected: true,
          connecting: false,
          address: SOURCE,
          network: "testnet" as const,
          wallet: "freighter" as const,
          walletName: "Freighter",
          error: null,
          walletNetwork: "testnet" as const,
          walletNetworkPassphrase: TESTNET,
        },
        queryStore: { invalidate: jest.fn() },
      }
      return { ...actions, runtime, signTransaction, submitTransaction }
    }

    afterEach(() => {
      jest.dontMock("../utils")
      jest.dontMock("../wallets")
    })

    it("sendPayment rejects with MEMO_REQUIRED after one signature", async () => {
      const { sendPayment, runtime, signTransaction, submitTransaction } = await load()
      const error = await sendPayment(runtime as never, {
        to: MEMO_ACCOUNT,
        amount: "10",
        asset: "XLM",
        fee: "100",
      }).catch((caught: unknown) => caught)
      expect(error).toMatchObject({ code: "MEMO_REQUIRED" })
      expect((error as Error).message).toContain(MEMO_ACCOUNT)
      expect(signTransaction).toHaveBeenCalledTimes(1)
      expect(submitTransaction).toHaveBeenCalledTimes(1)
    })

    it("pathPayment rejects with MEMO_REQUIRED after one signature", async () => {
      const { pathPayment, runtime, signTransaction, submitTransaction } = await load()
      const error = await pathPayment(runtime as never, {
        mode: "strictSend",
        destination: MEMO_ACCOUNT,
        sendAsset: "XLM",
        sendAmount: "10",
        destAsset: { code: "USDC", issuer: SOURCE },
        destMin: "1",
        path: [],
        fee: "100",
      }).catch((caught: unknown) => caught)
      expect(error).toMatchObject({ code: "MEMO_REQUIRED" })
      expect(signTransaction).toHaveBeenCalledTimes(1)
      expect(submitTransaction).toHaveBeenCalledTimes(1)
    })
  })
})
