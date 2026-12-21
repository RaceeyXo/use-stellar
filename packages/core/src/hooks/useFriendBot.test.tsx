// packages/core/src/hooks/useFriendbot.test.tsx

import React, { StrictMode, type ReactNode } from "react"
import { renderHook, act } from "@testing-library/react"
import { NETWORK_CONFIGS } from "../types"
import { useFriendbot } from "./useFriendBot"
import { useStellarContext } from "../context/StellarProvider"

const TESTNET_ACCOUNT = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"

jest.mock("../context/StellarProvider")

describe("useFriendbot", () => {
  const mockFetch = jest.fn()
  global.fetch = mockFetch as unknown as typeof fetch

  beforeEach(() => {
    jest.clearAllMocks()
    ;(useStellarContext as jest.Mock).mockReturnValue({
      network: "testnet",
      networkConfig: NETWORK_CONFIGS.testnet,
      queryStore: { invalidate: jest.fn() },
      wallet: { address: TESTNET_ACCOUNT },
    })
  })

  it("successfully funds an account via testnet friendbot", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true })
    const { result } = renderHook(() => useFriendbot())

    await act(async () => {
      await result.current.fund()
    })

    expect(mockFetch).toHaveBeenCalledWith(`https://friendbot.stellar.org?addr=${TESTNET_ACCOUNT}`)
    expect(result.current.funded).toBe(true)
    expect(result.current.error).toBeNull()
  })

  it("throws VALIDATION_ERROR instantly when on mainnet without making a request", async () => {
    ;(useStellarContext as jest.Mock).mockReturnValue({
      network: "mainnet",
      wallet: { address: TESTNET_ACCOUNT },
    })
    const { result } = renderHook(() => useFriendbot())

    await act(async () => {
      await expect(result.current.fund()).rejects.toThrow()
    })

    expect(mockFetch).not.toHaveBeenCalled()
    expect(result.current.error?.code).toBe("VALIDATION_ERROR")
  })

  it("throws WALLET_NOT_CONNECTED when no address is provided and wallet is disconnected", async () => {
    ;(useStellarContext as jest.Mock).mockReturnValue({
      network: "testnet",
      wallet: { address: null },
    })
    const { result } = renderHook(() => useFriendbot())

    await act(async () => {
      await expect(result.current.fund()).rejects.toThrow()
    })

    expect(result.current.error?.code).toBe("WALLET_NOT_CONNECTED")
  })

  it("rejects an invalid address before spending a request", async () => {
    const { result } = renderHook(() => useFriendbot())

    await act(async () => {
      await expect(result.current.fund("INVALID_ADDRESS_STRING")).rejects.toThrow()
    })

    expect(mockFetch).not.toHaveBeenCalled()
    expect(result.current.error?.code).toBe("VALIDATION_ERROR")
  })

  it("surfaces a distinct ALREADY_FUNDED error when friendbot returns 400", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () =>
        JSON.stringify({ extras: { result_codes: { operations: ["op_already_exists"] } } }),
    })
    const { result } = renderHook(() => useFriendbot())

    await act(async () => {
      await expect(result.current.fund()).rejects.toThrow()
    })

    expect(result.current.error?.code).toBe("ALREADY_FUNDED")
    expect(result.current.funded).toBe(false)
  })

  describe("React StrictMode (#552)", () => {
    const strict = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>

    it("funds an account and ends with funded: true and loading: false", async () => {
      mockFetch.mockResolvedValueOnce({ ok: true })
      const { result } = renderHook(() => useFriendbot(), { wrapper: strict })

      await act(async () => {
        await result.current.fund()
      })

      expect(result.current.funded).toBe(true)
      expect(result.current.loading).toBe(false)
    })

    it("makes no state update after an unmount during the request", async () => {
      let finish!: (value: { ok: boolean }) => void
      mockFetch.mockReturnValueOnce(new Promise(resolve => (finish = resolve)))
      const errors = jest.spyOn(console, "error").mockImplementation(() => undefined)
      const { result, unmount } = renderHook(() => useFriendbot(), { wrapper: strict })

      let pending!: Promise<void>
      act(() => {
        pending = result.current.fund()
      })
      unmount()
      await act(async () => {
        finish({ ok: true })
        await pending
      })

      expect(errors).not.toHaveBeenCalled()
      expect(result.current.funded).toBe(false)
      errors.mockRestore()
    })
  })
})
