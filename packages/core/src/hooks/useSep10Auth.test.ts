// packages/core/src/hooks/useSep10Auth.test.ts

import { renderHook, act } from "@testing-library/react"
import { useSep10Auth } from "./useSep10Auth"
import { useAnchor } from "./useAnchor"
import { useStellarContext } from "../context/StellarProvider"
import { isBrowser } from "../utils"
import { getWalletAdapter } from "../wallets"
import { WebAuth, Networks } from "@stellar/stellar-sdk"

jest.mock("./useAnchor")
jest.mock("../context/StellarProvider")
jest.mock("../utils")
// getWalletAdapter lives in ../wallets; automock it so tests can drive it.
jest.mock("../wallets")

// Mock WebAuth to control strict validation behavior
jest.mock("@stellar/stellar-sdk", () => {
  const actual = jest.requireActual("@stellar/stellar-sdk")
  return {
    ...actual,
    WebAuth: {
      readChallengeTx: jest.fn(),
    },
  }
})

describe("useSep10Auth", () => {
  const mockWallet = {
    connected: true,
    address: "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5",
    wallet: "test-wallet",
    walletNetwork: "testnet",
  }

  const mockNetworkConfig = {
    network: "testnet",
    networkPassphrase: Networks.TESTNET,
  }

  const mockSignTransaction = jest.fn()
  const mockFetch = jest.fn()
  global.fetch = mockFetch as unknown as typeof fetch

  beforeEach(() => {
    jest.clearAllMocks()
    ;(isBrowser as jest.Mock).mockReturnValue(true)
    ;(useStellarContext as jest.Mock).mockReturnValue({
      network: "testnet",
      networkConfig: mockNetworkConfig,
      wallet: mockWallet,
    })
    ;(useAnchor as jest.Mock).mockReturnValue({
      anchor: {
        webAuthEndpoint: "https://testanchor.stellar.org/auth",
        signingKey: "GCSIGNINGKEY...",
        homeDomain: "testanchor.stellar.org",
      },
      loading: false,
      error: null,
    })
    ;(getWalletAdapter as jest.Mock).mockReturnValue({
      signTransaction: mockSignTransaction,
    })
  })

  it("completes full round trip against testanchor.stellar.org and returns a JWT", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transaction: "mock-challenge-xdr" }),
    })
    ;(WebAuth.readChallengeTx as jest.Mock).mockReturnValue({
      clientAccountID: mockWallet.address,
      clientDomainAccountID: null,
    })

    mockSignTransaction.mockResolvedValue("mock-signed-xdr")

    const futureTime = Math.floor(Date.now() / 1000) + 3600
    const mockJwt = `header.${btoa(JSON.stringify({ exp: futureTime }))}.signature`

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ token: mockJwt }),
    })

    const { result } = renderHook(() => useSep10Auth({ homeDomain: "testanchor.stellar.org" }))

    let token: string | undefined
    await act(async () => {
      token = await result.current.authenticate()
    })

    expect(mockFetch).toHaveBeenCalledTimes(2)
    // Ensures expected signing key comes from useAnchor (GCSIGNINGKEY...)
    expect(WebAuth.readChallengeTx).toHaveBeenCalledWith(
      "mock-challenge-xdr",
      "GCSIGNINGKEY...",
      Networks.TESTNET,
      "testanchor.stellar.org",
      "testanchor.stellar.org"
    )
    // The wallet adapter takes the challenge XDR plus an options object — the
    // passphrase is what binds the signature to a network, so it must be there.
    expect(mockSignTransaction).toHaveBeenCalledWith("mock-challenge-xdr", {
      address: mockWallet.address,
      network: "testnet",
      networkPassphrase: Networks.TESTNET,
    })
    expect(token).toBe(mockJwt)
    expect(result.current.token).toBe(mockJwt)
    expect(result.current.authenticated).toBe(true)
    expect(result.current.expiresAt).toBeInstanceOf(Date)
  })

  it("feeds a tampered challenge and asserts signTransaction was never called", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transaction: "tampered-challenge-xdr" }),
    })
    ;(WebAuth.readChallengeTx as jest.Mock).mockImplementation(() => {
      throw new Error("Invalid sequence number")
    })

    const { result } = renderHook(() => useSep10Auth({ homeDomain: "testanchor.stellar.org" }))

    await act(async () => {
      await expect(result.current.authenticate()).rejects.toThrow(/Invalid sequence number/)
    })

    expect(mockSignTransaction).not.toHaveBeenCalled() // MUST NOT sign invalid challenge
    expect(result.current.error?.code).toBe("SEP10_VALIDATION_FAILED")
  })

  it("refuses a challenge naming a different account than the connected wallet", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transaction: "mock-challenge-xdr" }),
    })
    ;(WebAuth.readChallengeTx as jest.Mock).mockReturnValue({
      clientAccountID: "GDIFFERENTACCOUNT...",
      clientDomainAccountID: null,
    })

    const { result } = renderHook(() => useSep10Auth({ homeDomain: "testanchor.stellar.org" }))

    await act(async () => {
      await expect(result.current.authenticate()).rejects.toThrow(/client account ID mismatch/)
    })

    expect(mockSignTransaction).not.toHaveBeenCalled()
    expect(result.current.error?.code).toBe("SEP10_VALIDATION_FAILED")
  })

  describe("persisted tokens (#546)", () => {
    const ACCOUNT_A = mockWallet.address
    const ACCOUNT_B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
    const keyFor = (account: string) => `sep10_jwt_testanchor.stellar.org_${account}_testnet`
    const jwt = (expSecondsFromNow: number, tag = "") =>
      `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expSecondsFromNow, tag }))}.sig`

    function withAddress(address: string | null) {
      ;(useStellarContext as jest.Mock).mockReturnValue({
        network: "testnet",
        networkConfig: mockNetworkConfig,
        wallet: { ...mockWallet, address, connected: Boolean(address) },
      })
    }
    const render = () =>
      renderHook(() => useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true }))

    beforeEach(() => localStorage.clear())
    afterAll(() => localStorage.clear())

    it("restores the token after a reload: mount with no address, then reconnect", () => {
      const token = jwt(3600)
      localStorage.setItem(keyFor(ACCOUNT_A), token)

      withAddress(null) // page load: the wallet has not reconnected yet
      const { result, rerender } = render()
      expect(result.current.authenticated).toBe(false)

      withAddress(ACCOUNT_A)
      rerender()

      expect(result.current.token).toBe(token)
      expect(result.current.authenticated).toBe(true)
      expect(localStorage.getItem(keyFor(ACCOUNT_A))).toBe(token)
    })

    it("hides the token on disconnect but keeps it saved for the account", () => {
      const token = jwt(3600)
      localStorage.setItem(keyFor(ACCOUNT_A), token)
      withAddress(ACCOUNT_A)
      const { result, rerender } = render()
      expect(result.current.token).toBe(token)

      withAddress(null)
      rerender()

      expect(result.current.token).toBeNull()
      expect(localStorage.getItem(keyFor(ACCOUNT_A))).toBe(token)
    })

    it("never shows account A's token for account B, not even for one render", () => {
      const tokenA = jwt(3600, "a")
      localStorage.setItem(keyFor(ACCOUNT_A), tokenA)
      withAddress(ACCOUNT_A)
      const seen: (string | null)[] = []
      const { result, rerender } = renderHook(() => {
        const auth = useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true })
        seen.push(auth.token)
        return auth
      })
      expect(result.current.token).toBe(tokenA)

      withAddress(ACCOUNT_B)
      seen.length = 0
      rerender()

      expect(seen).not.toContain(tokenA)
      expect(result.current.token).toBeNull()
      // A's token stays under A's key; switching back restores it.
      expect(localStorage.getItem(keyFor(ACCOUNT_A))).toBe(tokenA)
      withAddress(ACCOUNT_A)
      rerender()
      expect(result.current.token).toBe(tokenA)
    })

    it("loads B's own saved token when switching to B", () => {
      const tokenA = jwt(3600, "a")
      const tokenB = jwt(3600, "b")
      localStorage.setItem(keyFor(ACCOUNT_A), tokenA)
      localStorage.setItem(keyFor(ACCOUNT_B), tokenB)
      withAddress(ACCOUNT_A)
      const { result, rerender } = render()

      withAddress(ACCOUNT_B)
      rerender()

      expect(result.current.token).toBe(tokenB)
    })

    it("removes an expired saved token", () => {
      localStorage.setItem(keyFor(ACCOUNT_A), jwt(-60))
      withAddress(ACCOUNT_A)
      const { result } = render()

      expect(result.current.authenticated).toBe(false)
      expect(localStorage.getItem(keyFor(ACCOUNT_A))).toBeNull()
    })

    it("logout() removes the current account's token only", () => {
      localStorage.setItem(keyFor(ACCOUNT_A), jwt(3600, "a"))
      localStorage.setItem(keyFor(ACCOUNT_B), jwt(3600, "b"))
      withAddress(ACCOUNT_A)
      const { result } = render()

      act(() => result.current.logout())

      expect(result.current.token).toBeNull()
      expect(localStorage.getItem(keyFor(ACCOUNT_A))).toBeNull()
      expect(localStorage.getItem(keyFor(ACCOUNT_B))).not.toBeNull()
    })
  })

  describe("custom storage and automatic expiry (#547)", () => {
    const ACCOUNT = mockWallet.address
    const key = `sep10_jwt_testanchor.stellar.org_${ACCOUNT}_testnet`
    const jwtExpiringIn = (ms: number) =>
      `header.${btoa(JSON.stringify({ exp: Math.floor((Date.now() + ms) / 1000) }))}.sig`

    /** An AsyncStorage-like adapter that answers on a later tick. */
    function asyncAdapter(initial: Record<string, string> = {}) {
      const data = new Map(Object.entries(initial))
      return {
        data,
        getItem: jest.fn(async (k: string) => data.get(k) ?? null),
        setItem: jest.fn(async (k: string, v: string) => void data.set(k, v)),
        removeItem: jest.fn(async (k: string) => void data.delete(k)),
      }
    }

    beforeEach(() => localStorage.clear())
    afterEach(() => jest.useRealTimers())

    it("restores a token from an async adapter, loading while it reads", async () => {
      const token = jwtExpiringIn(3_600_000)
      const storage = asyncAdapter({ [key]: token })
      const { result } = renderHook(() =>
        useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true, storage })
      )
      expect(result.current.loading).toBe(true)
      expect(result.current.token).toBeNull()

      await act(async () => {})

      expect(result.current.token).toBe(token)
      expect(result.current.loading).toBe(false)
      expect(storage.getItem).toHaveBeenCalledWith(key)
    })

    it("does not touch localStorage when another storage is passed", async () => {
      const getItem = jest.spyOn(Storage.prototype, "getItem")
      const setItem = jest.spyOn(Storage.prototype, "setItem")
      const removeItem = jest.spyOn(Storage.prototype, "removeItem")
      const storage = asyncAdapter()
      const { result } = renderHook(() =>
        useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true, storage })
      )
      await act(async () => {})
      act(() => result.current.logout())

      expect(getItem).not.toHaveBeenCalled()
      expect(setItem).not.toHaveBeenCalled()
      expect(removeItem).not.toHaveBeenCalled()
      getItem.mockRestore()
      setItem.mockRestore()
      removeItem.mockRestore()
    })

    it("uses sessionStorage when asked", () => {
      const token = jwtExpiringIn(3_600_000)
      sessionStorage.setItem(key, token)
      const { result } = renderHook(() =>
        useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true, storage: "session" })
      )
      expect(result.current.token).toBe(token)
      sessionStorage.clear()
    })

    it("turns authenticated false at expiry without another render trigger", () => {
      jest.useFakeTimers()
      localStorage.setItem(key, jwtExpiringIn(5_000))
      const { result } = renderHook(() =>
        useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true })
      )
      expect(result.current.authenticated).toBe(true)

      act(() => jest.advanceTimersByTime(6_000))

      expect(result.current.authenticated).toBe(false)
      expect(localStorage.getItem(key)).toBeNull()
    })

    it("handles expiries beyond the setTimeout limit", () => {
      jest.useFakeTimers()
      const thirtyDays = 30 * 24 * 3_600_000
      localStorage.setItem(key, jwtExpiringIn(thirtyDays))
      const { result } = renderHook(() =>
        useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true })
      )

      // A naive setTimeout(30 days) overflows and fires at once.
      act(() => jest.advanceTimersByTime(1_000))
      expect(result.current.authenticated).toBe(true)

      act(() => jest.advanceTimersByTime(thirtyDays))
      expect(result.current.authenticated).toBe(false)
    })

    it("leaves no timer after unmount", () => {
      jest.useFakeTimers()
      localStorage.setItem(key, jwtExpiringIn(60_000))
      const { unmount } = renderHook(() =>
        useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true })
      )
      expect(jest.getTimerCount()).toBe(1)

      unmount()

      expect(jest.getTimerCount()).toBe(0)
    })
  })

  it("surfaces WALLET_REQUEST_REJECTED when user rejects signing", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transaction: "mock-challenge-xdr" }),
    })
    ;(WebAuth.readChallengeTx as jest.Mock).mockReturnValue({
      clientAccountID: mockWallet.address,
      clientDomainAccountID: null,
    })

    mockSignTransaction.mockRejectedValue(new Error("User rejected"))

    const { result } = renderHook(() => useSep10Auth({ homeDomain: "testanchor.stellar.org" }))

    await act(async () => {
      await expect(result.current.authenticate()).rejects.toThrow()
    })

    expect(result.current.error?.code).toBe("WALLET_REQUEST_REJECTED")
  })

  // These tests build real SEP-10 challenges with throwaway testnet keys, so
  // the signatures checked here are real ones.
  describe("client domain signing", () => {
    // The real SDK, by file path: "@stellar/stellar-sdk" is mapped to the
    // hand-written mock, which has no WebAuth (see that file for why).
    const sdk = jest.requireActual(
      "../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js"
    ) as typeof import("@stellar/stellar-sdk")
    const HOME_DOMAIN = "testanchor.stellar.org"
    const CLIENT_DOMAIN = "wallet.example.org"
    const serverKey = sdk.Keypair.random()
    const clientKey = sdk.Keypair.random()
    const domainKey = sdk.Keypair.random()

    const challenge = (withClientDomain = true) =>
      sdk.WebAuth.buildChallengeTx(
        serverKey,
        clientKey.publicKey(),
        HOME_DOMAIN,
        300,
        Networks.TESTNET,
        HOME_DOMAIN,
        null,
        withClientDomain ? CLIENT_DOMAIN : undefined,
        withClientDomain ? domainKey.publicKey() : undefined
      )
    const signWith = (xdr: string, key: InstanceType<typeof sdk.Keypair>) => {
      const tx = new sdk.Transaction(xdr, Networks.TESTNET)
      tx.sign(key)
      return tx.toXdr()
    }
    const jwt = `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.sig`

    function serve(challengeXdr: string) {
      mockFetch
        .mockResolvedValueOnce({ ok: true, json: async () => ({ transaction: challengeXdr }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ token: jwt }) })
    }

    function render(signClientDomain?: (xdr: string, passphrase: string) => Promise<string>) {
      return renderHook(() =>
        useSep10Auth({ homeDomain: HOME_DOMAIN, clientDomain: CLIENT_DOMAIN, signClientDomain })
      )
    }

    beforeEach(() => {
      // Tests that fail before submitting leave the token response queued.
      mockFetch.mockReset()
      ;(WebAuth.readChallengeTx as jest.Mock).mockImplementation(sdk.WebAuth.readChallengeTx)
      ;(useStellarContext as jest.Mock).mockReturnValue({
        network: "testnet",
        networkConfig: mockNetworkConfig,
        wallet: { ...mockWallet, address: clientKey.publicKey() },
      })
      ;(useAnchor as jest.Mock).mockReturnValue({
        anchor: {
          webAuthEndpoint: `https://${HOME_DOMAIN}/auth`,
          signingKey: serverKey.publicKey(),
          homeDomain: HOME_DOMAIN,
        },
        loading: false,
        error: null,
      })
      mockSignTransaction.mockImplementation(async (xdr: string) => signWith(xdr, clientKey))
    })

    it("submits a challenge signed by the anchor, the wallet and the client domain", async () => {
      serve(challenge())
      const signClientDomain = jest.fn(async (xdr: string, passphrase: string) => {
        expect(passphrase).toBe(Networks.TESTNET)
        return signWith(xdr, domainKey)
      })
      const { result } = render(signClientDomain)

      let token: string | undefined
      await act(async () => {
        token = await result.current.authenticate()
      })

      expect(token).toBe(jwt)
      const submitted = JSON.parse(mockFetch.mock.calls[1][1].body).transaction
      const tx = new sdk.Transaction(submitted, Networks.TESTNET)
      for (const key of [serverKey, clientKey, domainKey]) {
        expect(tx.signatures.some(sig => key.verify(tx.hash(), sig.signature.toBytes()))).toBe(true)
      }
      // The callback gets the challenge after the wallet has signed it.
      const handed = new sdk.Transaction(signClientDomain.mock.calls[0][0], Networks.TESTNET)
      expect(
        handed.signatures.some(sig => clientKey.verify(handed.hash(), sig.signature.toBytes()))
      ).toBe(true)
    })

    it("fails with VALIDATION_ERROR before any request when the callback is missing", async () => {
      const { result } = render()

      await act(async () => {
        await expect(result.current.authenticate()).rejects.toThrow(/signClientDomain is required/)
      })

      expect(result.current.error?.code).toBe("VALIDATION_ERROR")
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it("rejects a callback that returns a different transaction", async () => {
      serve(challenge())
      const other = challenge()
      const { result } = render(async () => signWith(other, domainKey))

      await act(async () => {
        await expect(result.current.authenticate()).rejects.toThrow(/different transaction/)
      })

      expect(result.current.error?.code).toBe("SEP10_VALIDATION_FAILED")
      expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    it("rejects a callback that drops the wallet's signature", async () => {
      const original = challenge()
      serve(original)
      const { result } = render(async () => signWith(original, domainKey))

      await act(async () => {
        await expect(result.current.authenticate()).rejects.toThrow(/removed a signature/)
      })
      expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    it("rejects a signature from a key other than the client domain's", async () => {
      serve(challenge())
      const { result } = render(async xdr => signWith(xdr, sdk.Keypair.random()))

      await act(async () => {
        await expect(result.current.authenticate()).rejects.toThrow(/client domain's key/)
      })
      expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    it("refuses a challenge without a client_domain operation", async () => {
      serve(challenge(false))
      const signClientDomain = jest.fn()
      const { result } = render(signClientDomain)

      await act(async () => {
        await expect(result.current.authenticate()).rejects.toThrow(/no client_domain operation/)
      })

      expect(result.current.error?.code).toBe("SEP10_VALIDATION_FAILED")
      expect(signClientDomain).not.toHaveBeenCalled()
      expect(mockSignTransaction).not.toHaveBeenCalled()
    })
  })
})
