import { DEFAULT_POLL_INTERVAL, normalizePollInterval, startFocusAwarePoller } from "./poller"
import { FocusManager } from "./focusManager"

function hiddenDocument() {
  const listeners = new Set<() => void>()
  const doc = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }
  return {
    doc: doc as unknown as Document,
    set(state: DocumentVisibilityState) {
      doc.visibilityState = state
      listeners.forEach(listener => listener())
    },
  }
}

beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

describe("normalizePollInterval", () => {
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined, "5000"])(
    "falls back to the default for %p",
    value => expect(normalizePollInterval(value)).toBe(DEFAULT_POLL_INTERVAL)
  )
  it("keeps a positive number", () => expect(normalizePollInterval(1500)).toBe(1500))
})

describe("startFocusAwarePoller", () => {
  it("polls on the interval while focused", () => {
    const focus = new FocusManager({ platform: "native" })
    const poll = jest.fn()
    const stop = startFocusAwarePoller({ interval: 1000, poll, focusManager: focus })
    jest.advanceTimersByTime(3000)
    expect(poll).toHaveBeenCalledTimes(3)
    stop()
  })

  it("uses the default interval for 0 and NaN", () => {
    const focus = new FocusManager({ platform: "native" })
    for (const interval of [0, Number.NaN]) {
      const poll = jest.fn()
      const stop = startFocusAwarePoller({ interval, poll, focusManager: focus })
      jest.advanceTimersByTime(DEFAULT_POLL_INTERVAL - 1)
      expect(poll).not.toHaveBeenCalled()
      jest.advanceTimersByTime(1)
      expect(poll).toHaveBeenCalledTimes(1)
      stop()
    }
  })

  it("makes no request while hidden and refreshes once on focus", () => {
    const page = hiddenDocument()
    const focus = new FocusManager({ document: page.doc })
    const poll = jest.fn()
    const stop = startFocusAwarePoller({ interval: 1000, poll, focusManager: focus })

    page.set("hidden")
    jest.advanceTimersByTime(10_000)
    expect(poll).not.toHaveBeenCalled()

    page.set("visible")
    expect(poll).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(1000)
    expect(poll).toHaveBeenCalledTimes(2)
    stop()
  })

  it("does not start while the app is already hidden", () => {
    const page = hiddenDocument()
    page.set("hidden")
    const focus = new FocusManager({ document: page.doc })
    const poll = jest.fn()
    const stop = startFocusAwarePoller({ interval: 1000, poll, focusManager: focus })
    jest.advanceTimersByTime(5000)
    expect(poll).not.toHaveBeenCalled()
    stop()
  })

  it("skips polls while a Retry-After window is open, including the focus refresh", () => {
    const page = hiddenDocument()
    const focus = new FocusManager({ document: page.doc })
    const poll = jest.fn()
    let blockedUntil: number | null = Date.now() + 2500
    const stop = startFocusAwarePoller({
      interval: 1000,
      poll,
      blockedUntil: () => blockedUntil,
      focusManager: focus,
    })
    jest.advanceTimersByTime(2000)
    expect(poll).not.toHaveBeenCalled()
    page.set("hidden")
    page.set("visible")
    expect(poll).not.toHaveBeenCalled()
    jest.advanceTimersByTime(1000)
    expect(poll).toHaveBeenCalledTimes(1)
    blockedUntil = null
    jest.advanceTimersByTime(1000)
    expect(poll).toHaveBeenCalledTimes(2)
    stop()
  })

  it("skips a poll while a request is still in flight", () => {
    const focus = new FocusManager({ platform: "native" })
    const poll = jest.fn()
    let busy = true
    const stop = startFocusAwarePoller({
      interval: 1000,
      poll,
      isBusy: () => busy,
      focusManager: focus,
    })
    jest.advanceTimersByTime(3000)
    expect(poll).not.toHaveBeenCalled()
    busy = false
    jest.advanceTimersByTime(1000)
    expect(poll).toHaveBeenCalledTimes(1)
    stop()
  })

  it("clears its timer and focus subscription when stopped", () => {
    const page = hiddenDocument()
    const focus = new FocusManager({ document: page.doc })
    const poll = jest.fn()
    const stop = startFocusAwarePoller({ interval: 1000, poll, focusManager: focus })
    stop()
    jest.advanceTimersByTime(5000)
    page.set("hidden")
    page.set("visible")
    expect(poll).not.toHaveBeenCalled()
    expect(jest.getTimerCount()).toBe(0)
  })
})
