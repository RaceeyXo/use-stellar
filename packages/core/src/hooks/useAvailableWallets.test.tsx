import React from "react"
import { renderHook, act, waitFor } from "@testing-library/react"
import { useAvailableWallets } from "./useAvailableWallets"
import { useStellarContext } from "../context/StellarProvider"
import { getWalletAdapters } from "../wallets/registry"
import type { WalletAdapter } from "../wallets/types"

// The package has no react-dom types; only the server renderer is needed here.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- untyped module
const { renderToString } = require("react-dom/server") as {
  renderToString: (element: React.ReactElement) => string
}

jest.mock("../context/StellarProvider")
jest.mock("../wallets/registry", () => ({ getWalletAdapters: jest.fn() }))

const platform = (kind: "web" | "native" | "server") => ({
  kind,
  canConnectWallet: kind !== "server",
  hasLocalStorage: kind === "web",
  hasDom: kind === "web",
  isServer: kind === "server",
  storage: null,
})

function adapter(
  type: string,
  isAvailable: () => Promise<boolean>,
  platforms?: ("web" | "native")[],
  supported = true
): WalletAdapter {
  return {
    metadata: { type, name: type.toUpperCase(), supported, platforms },
    isAvailable: jest.fn(isAvailable),
    connect: jest.fn(),
    signTransaction: jest.fn(),
  } as unknown as WalletAdapter
}

const setAdapters = (adapters: WalletAdapter[]) =>
  (getWalletAdapters as jest.Mock).mockReturnValue(adapters)
const setPlatform = (kind: "web" | "native" | "server") =>
  (useStellarContext as jest.Mock).mockReturnValue({ platform: platform(kind) })

beforeEach(() => {
  jest.clearAllMocks()
  setPlatform("web")
})
afterEach(() => jest.useRealTimers())

it("lists each wallet with its status", async () => {
  setAdapters([
    adapter("alpha", async () => true, ["web"]),
    adapter("beta", async () => false, ["web", "native"]),
  ])
  const { result } = renderHook(() => useAvailableWallets())
  await waitFor(() => expect(result.current.checking).toBe(false))
  expect(result.current.wallets).toEqual([
    { type: "alpha", name: "ALPHA", status: "available" },
    { type: "beta", name: "BETA", status: "unavailable" },
  ])
})

it("shows checking while a wallet has not answered", async () => {
  let answer: (value: boolean) => void = () => undefined
  setAdapters([adapter("slow", () => new Promise<boolean>(resolve => (answer = resolve)))])
  const { result } = renderHook(() => useAvailableWallets())
  await waitFor(() => expect(result.current.wallets).toHaveLength(1))
  expect(result.current.wallets[0].status).toBe("checking")
  expect(result.current.checking).toBe(true)
  await act(async () => answer(true))
  expect(result.current.wallets[0].status).toBe("available")
  expect(result.current.checking).toBe(false)
})

it("an adapter that throws does not affect the others", async () => {
  setAdapters([
    adapter("broken", async () => {
      throw new Error("package missing")
    }),
    adapter("sync-broken", (() => {
      throw new Error("sync failure")
    }) as () => Promise<boolean>),
    adapter("good", async () => true),
  ])
  const { result } = renderHook(() => useAvailableWallets())
  await waitFor(() => expect(result.current.checking).toBe(false))
  expect(result.current.wallets.map(w => [w.type, w.status])).toEqual([
    ["broken", "unavailable"],
    ["sync-broken", "unavailable"],
    ["good", "available"],
  ])
})

it("an adapter that never answers times out without holding up the others", async () => {
  jest.useFakeTimers()
  setAdapters([
    adapter("hangs", () => new Promise<boolean>(() => undefined)),
    adapter("good", async () => true),
  ])
  const { result } = renderHook(() => useAvailableWallets({ timeout: 500 }))
  await act(async () => {
    await Promise.resolve()
  })
  expect(result.current.wallets.map(w => w.status)).toEqual(["checking", "available"])
  await act(async () => {
    jest.advanceTimersByTime(500)
  })
  expect(result.current.wallets.map(w => w.status)).toEqual(["unavailable", "available"])
  expect(result.current.checking).toBe(false)
})

it("checks every wallet at the same time", async () => {
  const started: string[] = []
  const pending = (type: string) => () => {
    started.push(type)
    return new Promise<boolean>(() => undefined)
  }
  setAdapters([adapter("a", pending("a")), adapter("b", pending("b"))])
  renderHook(() => useAvailableWallets())
  await waitFor(() => expect(started).toEqual(["a", "b"]))
})

it("leaves out wallets for another platform", async () => {
  setPlatform("native")
  setAdapters([
    adapter("web-only", async () => true, ["web"]),
    adapter("native-only", async () => true, ["native"]),
    adapter("anywhere", async () => true),
    adapter("unsupported", async () => true, ["native"], false),
  ])
  const { result } = renderHook(() => useAvailableWallets())
  await waitFor(() => expect(result.current.checking).toBe(false))
  expect(result.current.wallets.map(w => w.type)).toEqual(["native-only", "anywhere"])
})

it("makes no wallet calls on the server", async () => {
  setPlatform("server")
  const a = adapter("alpha", async () => true)
  setAdapters([a])
  const { result } = renderHook(() => useAvailableWallets())
  await act(async () => {
    await Promise.resolve()
  })
  expect(result.current.wallets).toEqual([])
  act(() => result.current.refresh())
  expect(a.isAvailable).not.toHaveBeenCalled()
})

it("renders the same empty list on the server and the first client render", () => {
  const a = adapter("alpha", async () => true)
  setAdapters([a])
  function Picker() {
    const { wallets } = useAvailableWallets()
    return (
      <ul>
        {wallets.map(w => (
          <li key={w.type}>{w.name}</li>
        ))}
      </ul>
    )
  }
  expect(renderToString(<Picker />)).toBe("<ul></ul>")
  expect(a.isAvailable).not.toHaveBeenCalled()
})

it("checks again when the window gets focus and on refresh()", async () => {
  let installed = false
  const late = adapter("late", async () => installed)
  setAdapters([late])
  const { result } = renderHook(() => useAvailableWallets())
  await waitFor(() => expect(result.current.wallets[0]?.status).toBe("unavailable"))

  installed = true
  await act(async () => {
    window.dispatchEvent(new Event("focus"))
  })
  await waitFor(() => expect(result.current.wallets[0].status).toBe("available"))

  installed = false
  await act(async () => result.current.refresh())
  await waitFor(() => expect(result.current.wallets[0].status).toBe("unavailable"))
  expect(late.isAvailable).toHaveBeenCalledTimes(3)
})

it("stops listening for focus after unmount", async () => {
  const a = adapter("alpha", async () => true)
  setAdapters([a])
  const { result, unmount } = renderHook(() => useAvailableWallets())
  await waitFor(() => expect(result.current.checking).toBe(false))
  unmount()
  window.dispatchEvent(new Event("focus"))
  expect(a.isAvailable).toHaveBeenCalledTimes(1)
})
