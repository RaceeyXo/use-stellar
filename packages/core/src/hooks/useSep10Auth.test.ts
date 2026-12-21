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

  it("clears token on wallet disconnect", async () => {
    const futureTime = Math.floor(Date.now() / 1000) + 3600
    const mockJwt = `header.${btoa(JSON.stringify({ exp: futureTime }))}.signature`

    Storage.prototype.getItem = jest.fn(() => mockJwt)
    Storage.prototype.removeItem = jest.fn()

    const { result, rerender } = renderHook(() =>
      useSep10Auth({ homeDomain: "testanchor.stellar.org", persist: true })
    )
    expect(result.current.token).toBe(mockJwt)
    ;(useStellarContext as jest.Mock).mockReturnValue({
      network: "testnet",
      networkConfig: mockNetworkConfig,
      wallet: { ...mockWallet, address: null }, // wallet disconnected
    })

    rerender()

    expect(result.current.token).toBeNull()
    expect(localStorage.removeItem).toHaveBeenCalled()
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

  it("fails when clientDomain is set but signClientDomain callback is missing", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transaction: "mock-challenge-xdr" }),
    })
    ;(WebAuth.readChallengeTx as jest.Mock).mockReturnValue({
      clientAccountID: mockWallet.address,
      clientDomainAccountID: "GCLIENTDOMAINACCOUNT...",
    })

    const { result } = renderHook(() =>
      useSep10Auth({
        homeDomain: "testanchor.stellar.org",
        clientDomain: "myapp.stellar.org",
        // signClientDomain intentionally omitted
      })
    )

    await act(async () => {
      await expect(result.current.authenticate()).rejects.toThrow(/signClientDomain callback is required/)
    })

    expect(result.current.error?.code).toBe("VALIDATION_ERROR")
  })

  it("calls signClientDomain callback when clientDomain is provided", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transaction: "mock-challenge-xdr" }),
    })
    ;(WebAuth.readChallengeTx as jest.Mock).mockReturnValue({
      clientAccountID: mockWallet.address,
      clientDomainAccountID: "GCLIENTDOMAINACCOUNT...",
    })

    mockSignTransaction.mockResolvedValue("mock-wallet-signed-xdr")

    const mockSignClientDomain = jest.fn().mockResolvedValue("mock-fully-signed-xdr")

    const futureTime = Math.floor(Date.now() / 1000) + 3600
    const mockJwt = `header.${btoa(JSON.stringify({ exp: futureTime }))}.signature`

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ token: mockJwt }),
    })

    const { result } = renderHook(() =>
      useSep10Auth({
        homeDomain: "testanchor.stellar.org",
        clientDomain: "myapp.stellar.org",
        signClientDomain: mockSignClientDomain,
      })
    )

    let token: string | undefined
    await act(async () => {
      token = await result.current.authenticate()
    })

    // Verify the callback was called with the wallet-signed XDR
    expect(mockSignClientDomain).toHaveBeenCalledWith("mock-wallet-signed-xdr", Networks.TESTNET)

    // Verify the fully signed XDR was submitted to the anchor
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.any(URL),
      expect.objectContaining({
        body: JSON.stringify({ transaction: "mock-fully-signed-xdr" }),
      })
    )

    expect(token).toBe(mockJwt)
  })

  it("rejects when signClientDomain returns a modified transaction", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transaction: "mock-challenge-xdr" }),
    })
    ;(WebAuth.readChallengeTx as jest.Mock).mockReturnValue({
      clientAccountID: mockWallet.address,
      clientDomainAccountID: "GCLIENTDOMAINACCOUNT...",
    })

    mockSignTransaction.mockResolvedValue("mock-wallet-signed-xdr")

    // Return a completely different transaction instead of adding a signature
    const mockSignClientDomain = jest.fn().mockResolvedValue("different-transaction-xdr")

    const { result } = renderHook(() =>
      useSep10Auth({
        homeDomain: "testanchor.stellar.org",
        clientDomain: "myapp.stellar.org",
        signClientDomain: mockSignClientDomain,
      })
    )

    await act(async () => {
      await expect(result.current.authenticate()).rejects.toThrow()
    })

    expect(result.current.error?.code).toBe("SEP10_VALIDATION_FAILED")
  })

  it("refuses when clientDomain is requested but challenge has no client_domain operation", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transaction: "mock-challenge-xdr" }),
    })
    ;(WebAuth.readChallengeTx as jest.Mock).mockReturnValue({
      clientAccountID: mockWallet.address,
      clientDomainAccountID: null, // No client domain operation in challenge
    })

    const mockSignClientDomain = jest.fn()

    const { result } = renderHook(() =>
      useSep10Auth({
        homeDomain: "testanchor.stellar.org",
        clientDomain: "myapp.stellar.org",
        signClientDomain: mockSignClientDomain,
      })
    )

    await act(async () => {
      await expect(result.current.authenticate()).rejects.toThrow(
        /Challenge does not include client_domain operation/
      )
    })

    expect(result.current.error?.code).toBe("SEP10_VALIDATION_FAILED")
    expect(mockSignClientDomain).not.toHaveBeenCalled()
  })
})
