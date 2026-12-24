import * as StellarSDK from "@stellar/stellar-sdk"
import { trezorAdapter, configureTrezorAdapter } from "./trezorAdapter"
import { NETWORK_PASSPHRASES } from "./constants"

jest.mock(
  "@trezor/connect",
  () => ({
    init: jest.fn(),
    stellarGetAddress: jest.fn(),
    stellarSignTransaction: jest.fn(),
  }),
  { virtual: true }
)

const mockTrezorConnect = jest.requireMock("@trezor/connect") as {
  init: jest.Mock
  stellarGetAddress: jest.Mock
  stellarSignTransaction: jest.Mock
}

// The real SDK, by path: the package name is mapped to the core SDK mock, which
// does not carry a full Keypair.
const { Keypair } = jest.requireActual(
  "../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js"
) as typeof StellarSDK

/**
 * A transaction and a real signature over it, as Trezor Connect returns them
 * (hex). The adapter verifies the signature against the signer, so a made-up
 * one would — correctly — be rejected.
 */
function signedFixture(networkPassphrase: string = NETWORK_PASSPHRASES.testnet) {
  const keypair = Keypair.random()
  const tx = new StellarSDK.TransactionBuilder(new StellarSDK.Account(keypair.publicKey(), "0"), {
    fee: "100",
    networkPassphrase,
  })
    .addOperation(
      StellarSDK.Operation.payment({
        destination: keypair.publicKey(),
        asset: StellarSDK.Asset.native(),
        amount: "100",
      })
    )
    .setTimeout(300)
    .build()
  const signature = keypair.sign(tx.hash())

  return {
    address: keypair.publicKey(),
    xdr: tx.toXdr(),
    trezorPayload: {
      publicKey: Buffer.from(keypair.rawPublicKey()).toString("hex"),
      signature: Buffer.from(signature).toString("hex"),
    },
    signatureBase64: Buffer.from(signature).toString("base64"),
  }
}

describe("trezorAdapter", () => {
  beforeEach(async () => {
    // Not `jest.resetModules()` here: the adapter is imported once at the top,
    // and a reset would hand its next import of `@trezor/connect` a fresh mock
    // instance — not the `mockTrezorConnect` these tests configure. Tests that
    // need a fresh adapter reset and re-import it themselves.
    jest.resetAllMocks()
    await trezorAdapter.disconnect?.()
  })

  describe("configuration", () => {
    it("throws wallet_unavailable when email is missing", () => {
      expect(() => {
        configureTrezorAdapter({
          email: "",
          appUrl: "https://example.com",
        })
      }).toThrow()
    })

    it("throws wallet_unavailable when appUrl is missing", () => {
      expect(() => {
        configureTrezorAdapter({
          email: "contact@example.com",
          appUrl: "",
        })
      }).toThrow()
    })

    it("accepts valid configuration", () => {
      expect(() => {
        configureTrezorAdapter({
          email: "contact@example.com",
          appUrl: "https://example.com",
        })
      }).not.toThrow()
    })

    it("accepts whole accountIndex values from 0 up", () => {
      expect(() => {
        configureTrezorAdapter({
          email: "contact@example.com",
          appUrl: "https://example.com",
          accountIndex: 0,
        })
        configureTrezorAdapter({
          email: "contact@example.com",
          appUrl: "https://example.com",
          accountIndex: 3,
        })
      }).not.toThrow()
    })

    it.each([
      -1,
      -3,
      1.5,
      0.25,
      -0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      2 ** 31,
      Number.MAX_SAFE_INTEGER,
    ])("rejects invalid accountIndex %p", invalidIndex => {
      expect(() => {
        configureTrezorAdapter({
          email: "contact@example.com",
          appUrl: "https://example.com",
          accountIndex: invalidIndex,
        })
      }).toThrow(/whole number from 0 up/i)
    })

    it("accepts the largest hardened index, 2^31 - 1", () => {
      expect(() =>
        configureTrezorAdapter({
          email: "contact@example.com",
          appUrl: "https://example.com",
          accountIndex: 2 ** 31 - 1,
        })
      ).not.toThrow()
    })

    it("rejects non-numeric accountIndex values and preserves prior valid config", async () => {
      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
        accountIndex: 3,
      })

      expect(() => {
        configureTrezorAdapter({
          email: "contact@example.com",
          appUrl: "https://example.com",
          accountIndex: "3" as unknown as number,
        })
      }).toThrow(/whole number from 0 up/i)

      expect(() => {
        configureTrezorAdapter({
          email: "contact@example.com",
          appUrl: "https://example.com",
          accountIndex: null as unknown as number,
        })
      }).toThrow(/whole number from 0 up/i)

      mockTrezorConnect.init.mockResolvedValue(undefined)
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5" },
      })

      await trezorAdapter.connect("testnet")
      expect(mockTrezorConnect.stellarGetAddress).toHaveBeenCalledWith({
        path: "m/44'/148'/3'",
        showOnTrezor: true,
      })
    })
  })

  describe("isAvailable", () => {
    it("returns false in React Native environment", async () => {
      const originalNavigator = global.navigator
      Object.defineProperty(global, "navigator", {
        value: { product: "ReactNative" },
        writable: true,
      })

      try {
        const result = await trezorAdapter.isAvailable()
        expect(result).toBe(false)
      } finally {
        Object.defineProperty(global, "navigator", {
          value: originalNavigator,
          writable: true,
        })
      }
    })

    it("returns true when Trezor is available and configured", async () => {
      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
      })

      mockTrezorConnect.init.mockResolvedValue(undefined)

      const result = await trezorAdapter.isAvailable()
      expect(result).toBe(true)
    })

    it("returns false when Trezor is not available", async () => {
      // Don't configure, so loading fails
      jest.resetModules()
      const { trezorAdapter: adapter } = await import("./trezorAdapter")

      const result = await adapter.isAvailable()
      expect(result).toBe(false)
    })
  })

  describe("connect", () => {
    beforeEach(() => {
      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
      })
      mockTrezorConnect.init.mockResolvedValue(undefined)
    })

    it("returns a connection with the Trezor address", async () => {
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: {
          address: "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5",
          path: [2147483692, 2147483796, 2147483648],
          serializedPath: "m/44'/148'/0'",
        },
      })

      const result = await trezorAdapter.connect("testnet")

      expect(result).toEqual({
        address: "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5",
        wallet: "trezor",
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      expect(mockTrezorConnect.stellarGetAddress).toHaveBeenCalledWith({
        path: "m/44'/148'/0'",
        showOnTrezor: true,
      })
    })

    it("connects with accountIndex 3 using path m/44'/148'/3'", async () => {
      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
        accountIndex: 3,
      })

      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: {
          address: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
          serializedPath: "m/44'/148'/3'",
        },
      })

      const result = await trezorAdapter.connect("testnet")

      expect(result).toEqual({
        address: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
        wallet: "trezor",
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })
      expect(mockTrezorConnect.stellarGetAddress).toHaveBeenCalledWith({
        path: "m/44'/148'/3'",
        showOnTrezor: true,
      })
    })

    it("throws wallet_access_rejected when user cancels on device", async () => {
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: false,
        payload: {
          error: "User cancelled the operation",
        },
      })

      await expect(trezorAdapter.connect("testnet")).rejects.toMatchObject({
        code: "wallet_access_rejected",
      })
    })

    it("throws wallet_unavailable when device is not found", async () => {
      mockTrezorConnect.stellarGetAddress.mockRejectedValue(new Error("Device not found"))

      await expect(trezorAdapter.connect("testnet")).rejects.toMatchObject({
        code: "wallet_unavailable",
      })
    })

    it("throws wallet_unavailable in React Native environment", async () => {
      const originalNavigator = global.navigator
      Object.defineProperty(global, "navigator", {
        value: { product: "ReactNative" },
        writable: true,
      })

      try {
        await expect(trezorAdapter.connect("testnet")).rejects.toMatchObject({
          code: "wallet_unavailable",
          message: expect.stringContaining("native app"),
        })
      } finally {
        Object.defineProperty(global, "navigator", {
          value: originalNavigator,
          writable: true,
        })
      }
    })

    it("throws wallet_unsupported for unknown networks", async () => {
      await expect(trezorAdapter.connect("custom")).rejects.toMatchObject({
        code: "wallet_unsupported",
      })
    })
  })

  describe("signTransaction", () => {
    beforeEach(() => {
      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
      })
      mockTrezorConnect.init.mockResolvedValue(undefined)
    })

    it("signs a transaction and returns a valid signed XDR", async () => {
      const fixture = signedFixture()
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: fixture.address },
      })
      mockTrezorConnect.stellarSignTransaction.mockResolvedValue({
        success: true,
        payload: fixture.trezorPayload,
      })

      const signedXdr = await trezorAdapter.signTransaction(fixture.xdr, {
        address: fixture.address,
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      const signedTx = StellarSDK.TransactionBuilder.fromXdr(signedXdr, NETWORK_PASSPHRASES.testnet)
      expect(signedTx.signatures).toHaveLength(1)
      expect(Buffer.from(signedTx.signatures[0].signature.toBytes()).toString("base64")).toBe(
        fixture.signatureBase64
      )
      expect(mockTrezorConnect.stellarGetAddress).toHaveBeenCalledWith({
        path: "m/44'/148'/0'",
        showOnTrezor: false,
      })
      expect(mockTrezorConnect.stellarSignTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "m/44'/148'/0'",
        })
      )
    })

    it("connects and signs with m/44'/148'/3' when accountIndex is 3", async () => {
      const account3 = signedFixture()
      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
        accountIndex: 3,
      })
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: account3.address },
      })
      mockTrezorConnect.stellarSignTransaction.mockResolvedValue({
        success: true,
        payload: account3.trezorPayload,
      })

      const connection = await trezorAdapter.connect("testnet")
      expect(connection.address).toBe(account3.address)

      const signedXdr = await trezorAdapter.signTransaction(account3.xdr, {
        address: account3.address,
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      const signedTx = StellarSDK.TransactionBuilder.fromXdr(signedXdr, NETWORK_PASSPHRASES.testnet)
      expect(signedTx.signatures).toHaveLength(1)
      expect(mockTrezorConnect.stellarGetAddress).toHaveBeenNthCalledWith(1, {
        path: "m/44'/148'/3'",
        showOnTrezor: true,
      })
      expect(mockTrezorConnect.stellarGetAddress).toHaveBeenNthCalledWith(2, {
        path: "m/44'/148'/3'",
        showOnTrezor: false,
      })
      expect(mockTrezorConnect.stellarSignTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "m/44'/148'/3'",
          networkPassphrase: NETWORK_PASSPHRASES.testnet,
        })
      )
    })

    it("keeps signing with the connected account even if accountIndex changes afterwards", async () => {
      const account3 = signedFixture()
      const account0 = signedFixture()

      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
        accountIndex: 3,
      })
      mockTrezorConnect.stellarGetAddress.mockImplementation(async ({ path }) => ({
        success: true,
        payload: {
          address: path === "m/44'/148'/3'" ? account3.address : account0.address,
        },
      }))
      mockTrezorConnect.stellarSignTransaction.mockResolvedValue({
        success: true,
        payload: account3.trezorPayload,
      })

      await trezorAdapter.connect("testnet")

      // Mutate configuration after connect without reconnecting
      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
        accountIndex: 0,
      })

      // Signing for the connected account still uses path m/44'/148'/3'
      const signedXdr = await trezorAdapter.signTransaction(account3.xdr, {
        address: account3.address,
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })
      const signedTx = StellarSDK.TransactionBuilder.fromXdr(signedXdr, NETWORK_PASSPHRASES.testnet)
      expect(signedTx.signatures).toHaveLength(1)
      expect(mockTrezorConnect.stellarSignTransaction).toHaveBeenLastCalledWith(
        expect.objectContaining({
          path: "m/44'/148'/3'",
        })
      )

      // Attempting to sign with another account's address does not switch accounts
      mockTrezorConnect.stellarSignTransaction.mockClear()
      await expect(
        trezorAdapter.signTransaction(account0.xdr, {
          address: account0.address,
          network: "testnet",
          networkPassphrase: NETWORK_PASSPHRASES.testnet,
        })
      ).rejects.toMatchObject({ code: "wallet_sign_failed" })
      expect(mockTrezorConnect.stellarSignTransaction).not.toHaveBeenCalled()
    })

    it("uses updated accountIndex only after disconnect and reconnect", async () => {
      const account0 = signedFixture()
      const account3 = signedFixture()

      mockTrezorConnect.stellarGetAddress.mockImplementation(async ({ path }) => ({
        success: true,
        payload: {
          address: path === "m/44'/148'/3'" ? account3.address : account0.address,
        },
      }))
      mockTrezorConnect.stellarSignTransaction.mockResolvedValue({
        success: true,
        payload: account3.trezorPayload,
      })

      await trezorAdapter.connect("testnet")
      await trezorAdapter.disconnect?.()

      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
        accountIndex: 3,
      })

      const reconnected = await trezorAdapter.connect("testnet")
      expect(reconnected.address).toBe(account3.address)

      await trezorAdapter.signTransaction(account3.xdr, {
        address: account3.address,
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      expect(mockTrezorConnect.stellarSignTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "m/44'/148'/3'",
        })
      )
    })

    it("rejects before signing when derived device address does not match options.address", async () => {
      const expected = signedFixture()
      const other = signedFixture()

      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: other.address },
      })

      await expect(
        trezorAdapter.signTransaction(expected.xdr, {
          address: expected.address,
          network: "testnet",
          networkPassphrase: NETWORK_PASSPHRASES.testnet,
        })
      ).rejects.toMatchObject({
        code: "wallet_sign_failed",
      })

      expect(mockTrezorConnect.stellarSignTransaction).not.toHaveBeenCalled()
    })

    it("rejects before signing when connected device address changes between connect and sign", async () => {
      const original = signedFixture()
      const swappedDevice = signedFixture()

      mockTrezorConnect.stellarGetAddress
        .mockResolvedValueOnce({
          success: true,
          payload: { address: original.address },
        })
        .mockResolvedValueOnce({
          success: true,
          payload: { address: swappedDevice.address },
        })

      await trezorAdapter.connect("testnet")

      await expect(
        trezorAdapter.signTransaction(original.xdr, {
          address: original.address,
          network: "testnet",
          networkPassphrase: NETWORK_PASSPHRASES.testnet,
        })
      ).rejects.toMatchObject({
        code: "wallet_sign_failed",
      })

      expect(mockTrezorConnect.stellarSignTransaction).not.toHaveBeenCalled()
    })

    it("rejects a signature that is not from the signing account", async () => {
      const fixture = signedFixture()
      const other = signedFixture()
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: fixture.address },
      })
      mockTrezorConnect.stellarSignTransaction.mockResolvedValue({
        success: true,
        payload: other.trezorPayload,
      })

      await expect(
        trezorAdapter.signTransaction(fixture.xdr, {
          address: fixture.address,
          network: "testnet",
          networkPassphrase: NETWORK_PASSPHRASES.testnet,
        })
      ).rejects.toMatchObject({ code: "wallet_sign_failed" })
    })

    it("passes the exact network passphrase to Trezor", async () => {
      const fixture = signedFixture()
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: fixture.address },
      })
      mockTrezorConnect.stellarSignTransaction.mockResolvedValue({
        success: true,
        payload: fixture.trezorPayload,
      })

      await trezorAdapter.signTransaction(fixture.xdr, {
        address: fixture.address,
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      expect(mockTrezorConnect.stellarSignTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          networkPassphrase: NETWORK_PASSPHRASES.testnet,
        })
      )
    })

    it("throws wallet_sign_failed when Trezor returns an error", async () => {
      const publicKey = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"

      const account = new StellarSDK.Account(publicKey, "0")
      const txBuilder = new StellarSDK.TransactionBuilder(account, {
        fee: "100",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      const tx = txBuilder
        .addOperation(
          StellarSDK.Operation.payment({
            destination: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
            asset: StellarSDK.Asset.native(),
            amount: "100",
          })
        )
        .setTimeout(300)
        .build()

      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: publicKey },
      })
      mockTrezorConnect.stellarSignTransaction.mockResolvedValue({
        success: false,
        payload: {
          error: "Signing failed",
        },
      })

      await expect(
        trezorAdapter.signTransaction(tx.toXdr(), {
          address: publicKey,
          network: "testnet",
          networkPassphrase: NETWORK_PASSPHRASES.testnet,
        })
      ).rejects.toMatchObject({
        code: "wallet_sign_failed",
      })
    })

    it("throws wallet_access_rejected when user rejects signing", async () => {
      const publicKey = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"

      const account = new StellarSDK.Account(publicKey, "0")
      const txBuilder = new StellarSDK.TransactionBuilder(account, {
        fee: "100",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      const tx = txBuilder
        .addOperation(
          StellarSDK.Operation.payment({
            destination: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
            asset: StellarSDK.Asset.native(),
            amount: "100",
          })
        )
        .setTimeout(300)
        .build()

      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: publicKey },
      })
      mockTrezorConnect.stellarSignTransaction.mockRejectedValue(new Error("User rejected signing"))

      await expect(
        trezorAdapter.signTransaction(tx.toXdr(), {
          address: publicKey,
          network: "testnet",
          networkPassphrase: NETWORK_PASSPHRASES.testnet,
        })
      ).rejects.toMatchObject({
        code: "wallet_access_rejected",
      })
    })

    it("throws wallet_network_mismatch when network passphrase doesn't match device", async () => {
      const publicKey = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"

      const account = new StellarSDK.Account(publicKey, "0")
      const txBuilder = new StellarSDK.TransactionBuilder(account, {
        fee: "100",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      const tx = txBuilder
        .addOperation(
          StellarSDK.Operation.payment({
            destination: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
            asset: StellarSDK.Asset.native(),
            amount: "100",
          })
        )
        .setTimeout(300)
        .build()

      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: publicKey },
      })
      mockTrezorConnect.stellarSignTransaction.mockRejectedValue(
        new Error("Network passphrase mismatch")
      )

      await expect(
        trezorAdapter.signTransaction(tx.toXdr(), {
          address: publicKey,
          network: "testnet",
          networkPassphrase: NETWORK_PASSPHRASES.testnet,
        })
      ).rejects.toMatchObject({
        code: "wallet_network_mismatch",
      })
    })

    it("throws wallet_sign_failed when network passphrase is missing", async () => {
      const publicKey = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"

      const account = new StellarSDK.Account(publicKey, "0")
      const txBuilder = new StellarSDK.TransactionBuilder(account, {
        fee: "100",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      const tx = txBuilder
        .addOperation(
          StellarSDK.Operation.payment({
            destination: "GDX76CSVSJMYE7PMG2JI7CMERG4CK3UNKX4G6SXZJCY2NLJEWXA2XRSS",
            asset: StellarSDK.Asset.native(),
            amount: "100",
          })
        )
        .setTimeout(300)
        .build()

      await expect(
        trezorAdapter.signTransaction(tx.toXdr(), {
          address: publicKey,
          network: "testnet",
          networkPassphrase: "", // Missing passphrase
        })
      ).rejects.toMatchObject({
        code: "wallet_sign_failed",
      })
    })
  })

  describe("Trezor Connect 9 and 10 (#744)", () => {
    beforeEach(() => {
      configureTrezorAdapter({ email: "contact@example.com", appUrl: "https://example.com" })
      mockTrezorConnect.init.mockResolvedValue(undefined)
    })
    afterEach(() => {
      delete (mockTrezorConnect as { selectAccount?: unknown }).selectAccount
    })

    async function signWith(fixture: ReturnType<typeof signedFixture>, passphrase: string) {
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: fixture.address },
      })
      mockTrezorConnect.stellarSignTransaction.mockResolvedValue({
        success: true,
        payload: fixture.trezorPayload,
      })
      return trezorAdapter.signTransaction(fixture.xdr, {
        address: fixture.address,
        network: "testnet",
        networkPassphrase: passphrase,
      })
    }

    it("sends the transaction as XDR to Connect 10", async () => {
      ;(mockTrezorConnect as { selectAccount?: unknown }).selectAccount = jest.fn()
      const fixture = signedFixture()
      await signWith(fixture, NETWORK_PASSPHRASES.testnet)

      expect(mockTrezorConnect.stellarSignTransaction).toHaveBeenCalledWith({
        path: "m/44'/148'/0'",
        xdrBase64: fixture.xdr,
        testnet: true,
      })
    })

    it("sends Connect 9 the parsed transaction its schema requires", async () => {
      const fixture = signedFixture()
      const signed = await signWith(fixture, NETWORK_PASSPHRASES.testnet)

      const params = mockTrezorConnect.stellarSignTransaction.mock.calls[0][0]
      expect(params).not.toHaveProperty("xdrBase64")
      expect(params).toMatchObject({
        path: "m/44'/148'/0'",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
        transaction: {
          source: fixture.address,
          fee: 100,
          operations: [
            {
              type: "payment",
              destination: fixture.address,
              asset: { type: 0 },
              amount: "1000000000",
            },
          ],
        },
      })
      expect(
        StellarSDK.TransactionBuilder.fromXdr(signed, NETWORK_PASSPHRASES.testnet).signatures
      ).toHaveLength(1)
    })

    it("initializes Connect with the appName that Connect 10 requires", async () => {
      jest.resetModules()
      const { trezorAdapter: adapter, configureTrezorAdapter: configure } =
        await import("./trezorAdapter")
      const fresh = jest.requireMock("@trezor/connect") as typeof mockTrezorConnect
      fresh.init.mockResolvedValue(undefined)
      fresh.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5" },
      })

      configure({ email: "contact@example.com", appUrl: "https://wallet.example.com/app" })
      await adapter.connect("testnet")
      expect(fresh.init).toHaveBeenCalledWith({
        manifest: {
          email: "contact@example.com",
          appUrl: "https://wallet.example.com/app",
          appName: "wallet.example.com",
        },
      })
    })

    it("passes appName and appIcon through, and rejects an empty appName", () => {
      expect(() =>
        configureTrezorAdapter({ email: "a@b.co", appUrl: "https://b.co", appName: "  " })
      ).toThrow(expect.objectContaining({ code: "wallet_unavailable" }))
      expect(() =>
        configureTrezorAdapter({
          email: "a@b.co",
          appUrl: "https://b.co",
          appName: "My App",
          appIcon: "https://b.co/icon.png",
        })
      ).not.toThrow()
    })
  })

  describe("getNetworkDetails", () => {
    it("returns network details for testnet", async () => {
      const details = await trezorAdapter.getNetworkDetails("testnet")

      expect(details).toEqual({
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })
    })

    it("returns network details for mainnet", async () => {
      const details = await trezorAdapter.getNetworkDetails("mainnet")

      expect(details).toEqual({
        network: "mainnet",
        networkPassphrase: NETWORK_PASSPHRASES.mainnet,
      })
    })

    it("throws wallet_unsupported for unknown networks", async () => {
      await expect(trezorAdapter.getNetworkDetails("custom")).rejects.toMatchObject({
        code: "wallet_unsupported",
      })
    })
  })

  describe("metadata", () => {
    it("exposes correct metadata", () => {
      expect(trezorAdapter.metadata).toEqual({
        type: "trezor",
        name: "Trezor",
        supported: true,
        platforms: ["web"],
      })
    })
  })

  describe("lazy loading", () => {
    it("does not load @trezor/connect at module import time", async () => {
      // This test verifies that importing trezorAdapter doesn't trigger SDK loading
      jest.resetModules()
      jest.clearAllMocks()

      // Import the adapter without calling any methods
      await import("./trezorAdapter")

      // The mock should not have been called
      expect(mockTrezorConnect.init).not.toHaveBeenCalled()
    })

    it("loads @trezor/connect only when connect is called", async () => {
      jest.resetModules()
      jest.clearAllMocks()

      // Import fresh adapter — and the fresh @trezor/connect mock it will load.
      const { trezorAdapter: adapter, configureTrezorAdapter: configure } =
        await import("./trezorAdapter")
      const mockTrezorConnect = jest.requireMock("@trezor/connect") as {
        init: jest.Mock
        stellarGetAddress: jest.Mock
      }

      configure({
        email: "contact@example.com",
        appUrl: "https://example.com",
      })

      mockTrezorConnect.init.mockResolvedValue(undefined)
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: {
          address: "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5",
        },
      })

      // init should not have been called yet
      expect(mockTrezorConnect.init).not.toHaveBeenCalled()

      // Call connect
      await adapter.connect("testnet")

      // Now init should have been called
      expect(mockTrezorConnect.init).toHaveBeenCalled()
    })
  })

  describe("error mapping", () => {
    beforeEach(() => {
      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
      })
      mockTrezorConnect.init.mockResolvedValue(undefined)
    })

    it("maps 'cancelled' error to wallet_access_rejected", async () => {
      mockTrezorConnect.stellarGetAddress.mockRejectedValue(new Error("action cancelled"))

      await expect(trezorAdapter.connect("testnet")).rejects.toMatchObject({
        code: "wallet_access_rejected",
      })
    })

    it("maps 'not found' error to wallet_unavailable", async () => {
      mockTrezorConnect.stellarGetAddress.mockRejectedValue(new Error("Device not found"))

      await expect(trezorAdapter.connect("testnet")).rejects.toMatchObject({
        code: "wallet_unavailable",
      })
    })

    it("maps 'bridge' error to wallet_unavailable", async () => {
      mockTrezorConnect.stellarGetAddress.mockRejectedValue(new Error("Bridge is not running"))

      await expect(trezorAdapter.connect("testnet")).rejects.toMatchObject({
        code: "wallet_unavailable",
      })
    })

    it("maps 'passphrase' error to wallet_network_mismatch", async () => {
      mockTrezorConnect.stellarGetAddress.mockRejectedValue(
        new Error("Network passphrase mismatch")
      )

      await expect(trezorAdapter.connect("testnet")).rejects.toMatchObject({
        code: "wallet_network_mismatch",
      })
    })

    it("defaults to wallet_sign_failed for unmapped errors", async () => {
      mockTrezorConnect.stellarGetAddress.mockRejectedValue(new Error("Unknown error"))

      await expect(trezorAdapter.connect("testnet")).rejects.toMatchObject({
        code: "wallet_sign_failed",
      })
    })
  })

  describe("adapter contract compliance", () => {
    beforeEach(() => {
      configureTrezorAdapter({
        email: "contact@example.com",
        appUrl: "https://example.com",
      })
      mockTrezorConnect.init.mockResolvedValue(undefined)
    })

    it("implements required WalletAdapter methods", () => {
      expect(typeof trezorAdapter.metadata).toBe("object")
      expect(typeof trezorAdapter.isAvailable).toBe("function")
      expect(typeof trezorAdapter.connect).toBe("function")
      expect(typeof trezorAdapter.getNetworkDetails).toBe("function")
      expect(typeof trezorAdapter.signTransaction).toBe("function")
    })

    it("connect returns WalletConnection with required fields", async () => {
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: {
          address: "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5",
        },
      })

      const connection = await trezorAdapter.connect("testnet")

      expect(connection).toHaveProperty("address")
      expect(connection).toHaveProperty("wallet")
      expect(connection).toHaveProperty("network")
      expect(connection).toHaveProperty("networkPassphrase")

      expect(connection.wallet).toBe("trezor")
      expect(connection.address).toBeTruthy()
    })

    it("signTransaction returns a valid XDR string", async () => {
      const fixture = signedFixture()
      mockTrezorConnect.stellarGetAddress.mockResolvedValue({
        success: true,
        payload: { address: fixture.address },
      })
      mockTrezorConnect.stellarSignTransaction.mockResolvedValue({
        success: true,
        payload: fixture.trezorPayload,
      })

      const result = await trezorAdapter.signTransaction(fixture.xdr, {
        address: fixture.address,
        network: "testnet",
        networkPassphrase: NETWORK_PASSPHRASES.testnet,
      })

      expect(typeof result).toBe("string")
      expect(() => {
        StellarSDK.TransactionBuilder.fromXdr(result, NETWORK_PASSPHRASES.testnet)
      }).not.toThrow()
    })
  })
})
