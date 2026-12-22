import { Networks } from "@stellar/stellar-sdk"
import { fetchFederationLookup } from "./federation"
import { fetchAccountExists } from "./account"
import { detectRecipientKind, federationMemo, resolveRecipient } from "./recipient"

jest.mock("./federation", () => ({
  ...jest.requireActual("./federation"),
  fetchFederationLookup: jest.fn(),
}))
jest.mock("./account", () => ({
  ...jest.requireActual("./account"),
  fetchAccountExists: jest.fn(),
}))

const ACCOUNT = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
const MUXED = "MBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLEAAAAAAAAAAAFJN3W"
const CONTRACT = "CAEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQTD2L"
// ACCOUNT with its last character changed: the checksum no longer matches.
const BAD_CHECKSUM = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA6"

const networkConfig = {
  network: "testnet" as const,
  horizonUrl: "https://horizon-testnet.stellar.org",
  networkPassphrase: Networks.TESTNET,
}

const lookup = jest.mocked(fetchFederationLookup)
const exists = jest.mocked(fetchAccountExists)

describe("queries/recipient", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    exists.mockResolvedValue({ exists: true, reason: "exists" })
  })

  describe("detectRecipientKind", () => {
    it.each([
      [ACCOUNT, "account"],
      [` ${ACCOUNT} `, "account"],
      [MUXED, "muxed"],
      [CONTRACT, "contract"],
      ["alice*testanchor.stellar.org", "federated"],
      [BAD_CHECKSUM, "invalid"],
      ["hello", "invalid"],
      ["", "invalid"],
    ])("%s is %s", (input, kind) => {
      expect(detectRecipientKind(input)).toBe(kind)
    })
  })

  it("passes a G address through and reports that it exists", async () => {
    await expect(resolveRecipient(networkConfig, { input: ACCOUNT })).resolves.toEqual({
      input: ACCOUNT,
      kind: "account",
      destination: ACCOUNT,
      accountId: ACCOUNT,
      exists: true,
    })
    expect(exists).toHaveBeenCalledWith(networkConfig, { address: ACCOUNT }, {})
    expect(lookup).not.toHaveBeenCalled()
  })

  it("reports an unfunded account as not existing", async () => {
    exists.mockResolvedValue({ exists: false, reason: "not_funded" })
    await expect(resolveRecipient(networkConfig, { input: ACCOUNT })).resolves.toMatchObject({
      exists: false,
    })
  })

  it("keeps an M address as the destination and checks the account behind it", async () => {
    await expect(resolveRecipient(networkConfig, { input: MUXED })).resolves.toEqual({
      input: MUXED,
      kind: "muxed",
      destination: MUXED,
      accountId: ACCOUNT,
      exists: true,
    })
    expect(exists).toHaveBeenCalledWith(networkConfig, { address: ACCOUNT }, {})
  })

  it("resolves a federated name and returns the memo with its type", async () => {
    lookup.mockResolvedValue({
      stellarAddress: "alice*testanchor.stellar.org",
      accountId: ACCOUNT,
      memoType: "id",
      memo: "12345",
    })
    await expect(
      resolveRecipient(networkConfig, { input: "alice*testanchor.stellar.org" })
    ).resolves.toEqual({
      input: "alice*testanchor.stellar.org",
      kind: "federated",
      destination: ACCOUNT,
      accountId: ACCOUNT,
      memo: { type: "id", value: "12345" },
      exists: true,
    })
  })

  it("leaves memo out when the federation record has none", async () => {
    lookup.mockResolvedValue({ stellarAddress: "bob*testanchor.stellar.org", accountId: ACCOUNT })
    const resolved = await resolveRecipient(networkConfig, {
      input: "bob*testanchor.stellar.org",
    })
    expect(resolved).not.toHaveProperty("memo")
  })

  it("refuses a federation answer that is not an account", async () => {
    lookup.mockResolvedValue({ stellarAddress: "x*testanchor.stellar.org", accountId: CONTRACT })
    await expect(
      resolveRecipient(networkConfig, { input: "x*testanchor.stellar.org" })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })

  it("rejects a contract address clearly, without any network request", async () => {
    const error = await resolveRecipient(networkConfig, { input: CONTRACT }).catch(e => e)
    expect(error.code).toBe("VALIDATION_ERROR")
    expect(error.message).toMatch(/contract address/)
    expect(error.message).toMatch(/cannot be sent to a contract/)
    expect(exists).not.toHaveBeenCalled()
  })

  it.each([BAD_CHECKSUM, "not an address", "alice*"])(
    "rejects invalid input %p with VALIDATION_ERROR",
    async input => {
      await expect(resolveRecipient(networkConfig, { input })).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
      })
      expect(lookup).not.toHaveBeenCalled()
      expect(exists).not.toHaveBeenCalled()
    }
  )

  describe("federationMemo", () => {
    const record = { stellarAddress: "a*testanchor.stellar.org", accountId: ACCOUNT }

    it("maps text and id memos", () => {
      expect(federationMemo({ ...record, memoType: "text", memo: "hi" })).toEqual({
        type: "text",
        value: "hi",
      })
      expect(federationMemo({ ...record, memoType: "id", memo: "7" })).toEqual({
        type: "id",
        value: "7",
      })
    })

    it("converts a base64 hash memo to the hex sendPayment takes", () => {
      expect(
        federationMemo({
          ...record,
          memoType: "hash",
          memo: "q6urq6urq6urq6urq6urq6urq6urq6urq6urq6urq6s=",
        })
      ).toEqual({ type: "hash", value: "ab".repeat(32) })
    })

    it("returns undefined without a memo and rejects an unknown type", () => {
      expect(federationMemo(record)).toBeUndefined()
      expect(() => federationMemo({ ...record, memoType: "weird", memo: "x" })).toThrow(
        expect.objectContaining({ code: "INVALID_MEMO" })
      )
    })
  })
})
