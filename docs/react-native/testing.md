# Testing

`@use-stellar/react-native/test-utils` provides helpers to test your React Native components with a `StellarProvider` wrapper and controllable AppState, NetInfo, AsyncStorage, and Linking mocks.

It is a separate entry point: importing it never adds Jest helpers to your app's bundle.

## Overview

The test utilities include:

- **Mock provider** — render components with mocked `StellarProvider`
- **Lifecycle controls** — simulate app state changes (foreground/background)
- **Network controls** — simulate connectivity changes (online/offline)
- **Storage** — in-memory AsyncStorage mock
- **Deep links** — mock Linking for signing flows

## Installation

The helpers render through React Native Testing Library (RNTL). Install the RNTL line that matches your React version, with its renderer, as dev dependencies:

| Your app                         | Install                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| React 19, React Native 0.78+     | `@testing-library/react-native@14` and `test-renderer` (1.x matching your React 19 minor, e.g. 1.3 for React 19.3) |
| React 18, React Native 0.71–0.77 | `@testing-library/react-native@13` (or 12) and `react-test-renderer` matching your React version                   |

```bash
# React 19
npm install --save-dev @testing-library/react-native test-renderer@1.3
# React 18
npm install --save-dev @testing-library/react-native@13 react-test-renderer@18
```

The helpers return whatever your RNTL version returns. On RNTL 14, `render`, `renderHook`, `fireEvent` and `act` are async, so `renderWithStellar` and `renderHookWithStellar` return Promises there. Write `await renderWithStellar(...)` in every test: it works on all supported versions and is required on RNTL 14. The examples below are written that way.

## Jest Setup

Point the modules your app loads at the mocks once, in a setup file. The helpers below (`setAppState`, `setOnline`, `openUrl`, ...) then drive the same instances your code under test uses.

```js
// jest.config.js
module.exports = {
  preset: "react-native",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
}
```

```ts
// jest.setup.ts
import { installReactNativeMocks, resetAllMocks } from "@use-stellar/react-native/test-utils"

// NetInfo and AsyncStorage: replace the native modules with the mocks.
jest.mock(
  "@react-native-community/netinfo",
  () => jest.requireActual("@use-stellar/react-native/test-utils").mockNetInfo
)
jest.mock(
  "@react-native-async-storage/async-storage",
  () => jest.requireActual("@use-stellar/react-native/test-utils").mockAsyncStorage
)

// AppState and Linking: swap them on react-native itself.
installReactNativeMocks()

jest.useFakeTimers()

beforeEach(() => {
  resetAllMocks()
})
```

On RNTL 12 or 13, also add `import "@testing-library/react-native/extend-expect"` at the top of this file to load the Jest matchers (`toBeOnTheScreen`, ...). RNTL 14 registers them itself and no longer has that entry.

`installReactNativeMocks()` is used instead of `jest.mock("react-native", ...)`: a factory for `react-native` that loads these helpers would load `react-native` again from inside its own mock.

## Basic Setup

```tsx
import { renderWithStellar, setAppState, setOnline } from "@use-stellar/react-native/test-utils"
import { render, screen } from "@testing-library/react-native"

describe("MyComponent", () => {
  it("displays balance on load", async () => {
    const { getByText } = await renderWithStellar(<MyComponent />)

    expect(getByText(/loading/i)).toBeOnTheScreen()
  })
})
```

## renderWithStellar

Wraps your component with a mocked `StellarProvider` and test configuration.

```typescript
renderWithStellar(ui: ReactElement, options?: RenderWithStellarOptions)
```

Returns what RNTL's `render` returns for your version: the render result on RNTL 12 and 13, a Promise of it on RNTL 14. Always `await` it.

Options:

```typescript
interface RenderWithStellarOptions {
  network?: "testnet" | "mainnet" // Default: "testnet"
  providerProps?: Partial<StellarProviderProps>
}
```

Example:

```tsx
import { renderWithStellar } from "@use-stellar/react-native/test-utils"

it("works on mainnet", async () => {
  await renderWithStellar(<MyComponent />, {
    network: "mainnet",
  })
})

it("with custom provider props", async () => {
  await renderWithStellar(<MyComponent />, {
    providerProps: {
      autoConnect: true,
      warnOnFallback: false,
    },
  })
})
```

## renderHookWithStellar

Renders a hook inside the same `StellarProvider`, for testing your own hooks without a component.

```tsx
import { renderHookWithStellar } from "@use-stellar/react-native/test-utils"

it("starts on testnet", async () => {
  const { result, unmount } = await renderHookWithStellar(() => useNetwork(), {
    network: "testnet",
  })
  expect(result.current.network).toBe("testnet")
  await unmount()
})
```

Options are `network` and `networkConfig`. It is built on RNTL's `renderHook`, so it returns `{ result, rerender, unmount }` on RNTL 12 and 13 and a Promise of it on RNTL 14.

## App State Control

Simulate app lifecycle transitions (foreground/background):

```typescript
setAppState(state: "active" | "background" | "inactive" | "unknown" | "extension")
getAppState(): string
getAppStateListenerCount(): number
```

Example:

```tsx
import { renderWithStellar, setAppState } from "@use-stellar/react-native/test-utils"

it("pauses polling when backgrounded", async () => {
  await renderWithStellar(<PollingComponent />)

  // App goes to background
  setAppState("background")
  jest.advanceTimersByTime(5000)

  // Verify polling paused
  expect(mockServer.loadAccount).toHaveBeenCalledTimes(1)

  // App returns to foreground
  setAppState("active")
  jest.advanceTimersByTime(1000)

  // Polling resumes
  expect(mockServer.loadAccount.mock.calls.length).toBeGreaterThan(1)
})
```

## Network Control

Simulate network connectivity changes:

```typescript
setOnline(isConnected: boolean)
getNetInfoState(): NetInfoState
getNetInfoListenerCount(): number
```

Example:

```tsx
import { screen } from "@testing-library/react-native"
import { renderWithStellar, setOnline } from "@use-stellar/react-native/test-utils"

it("handles offline gracefully", async () => {
  await renderWithStellar(<OfflineAwareComponent />)

  setOnline(false)
  jest.advanceTimersByTime(1000)

  expect(screen.getByText(/offline/i)).toBeOnTheScreen()

  setOnline(true)
  jest.advanceTimersByTime(1000)

  expect(screen.queryByText(/offline/i)).not.toBeOnTheScreen()
})
```

## Storage Control

Mock AsyncStorage for testing session persistence:

```typescript
getAsyncStorageMap(): Map<string, string>
getAsyncStorageValue(key: string): string | undefined
setAsyncStorageValue(key: string, value: string): void
```

Example:

```tsx
import { renderWithStellar, getAsyncStorageValue } from "@use-stellar/react-native/test-utils"

it("persists wallet session", async () => {
  await renderWithStellar(<WalletComponent />, {
    providerProps: { autoConnect: true },
  })

  // Simulate user connecting
  // ...

  const stored = getAsyncStorageValue("@use-stellar/address")
  expect(stored).toBe("G...")
})
```

## Deep Links

Mock the Linking module for testing signing flows:

```typescript
openUrl(url: string): Promise<void>
getOpenedUrls(): string[]
getLastOpenedUrl(): string | undefined
setLinkingSuccess(shouldSucceed: boolean): void
```

Example:

```tsx
import { fireEvent, screen } from "@testing-library/react-native"
import { renderWithStellar, openUrl, getOpenedUrls } from "@use-stellar/react-native/test-utils"

it("handles deep links from signing", async () => {
  await renderWithStellar(<SigningComponent />)

  // Trigger signing
  const button = screen.getByText(/sign/i)
  await fireEvent.press(button)

  // Verify the wallet was opened
  const urls = getOpenedUrls()
  expect(urls[0]).toMatch(/wallet-connect/)

  // Simulate returning from wallet with signed XDR
  const deepLinkUrl = "myapp://sign?requestId=abc123&xdr=AxBf..."
  await openUrl(deepLinkUrl)

  // Verify signing completed
  expect(screen.getByText(/success/i)).toBeOnTheScreen()
})
```

## Fake Timers

The setup above turns on fake timers (`jest.useFakeTimers()`). Advance time explicitly:

```tsx
import { renderWithStellar } from "@use-stellar/react-native/test-utils"

it("retries after 5 seconds", async () => {
  await renderWithStellar(<RetryComponent />)

  jest.advanceTimersByTime(5000)

  // Verify retry happened
})
```

## Complete Example

```tsx
import { renderWithStellar, setAppState, setOnline } from "@use-stellar/react-native/test-utils"
import { screen, fireEvent, waitFor } from "@testing-library/react-native"
import { MyComponent } from "./MyComponent"

describe("MyComponent", () => {
  beforeEach(() => {
    // Mocks reset automatically; this is optional
  })

  it("loads account on mount", async () => {
    await renderWithStellar(<MyComponent />)

    expect(screen.getByText(/loading/i)).toBeOnTheScreen()

    await waitFor(() => {
      expect(screen.getByText(/account loaded/i)).toBeOnTheScreen()
    })
  })

  it("pauses loading when offline", async () => {
    await renderWithStellar(<MyComponent />)

    setOnline(false)
    jest.advanceTimersByTime(1000)

    // Verify offline state
    expect(screen.getByText(/offline/i)).toBeOnTheScreen()
  })

  it("pauses polling when backgrounded", async () => {
    await renderWithStellar(<MyComponent />)

    setAppState("background")
    jest.advanceTimersByTime(5000)

    // Verify polling is paused
    expect(screen.queryByText(/refreshing/i)).not.toBeOnTheScreen()
  })

  it("resumes polling when brought to foreground", async () => {
    await renderWithStellar(<MyComponent />)

    setAppState("background")
    jest.advanceTimersByTime(2000)

    setAppState("active")
    jest.advanceTimersByTime(1000)

    // Verify polling resumed
    expect(screen.getByText(/refreshing/i)).toBeOnTheScreen()
  })

  it("signs transaction with WalletConnect", async () => {
    await renderWithStellar(<SigningComponent />)

    const signButton = screen.getByText(/sign/i)
    await fireEvent.press(signButton)

    await waitFor(() => {
      expect(screen.getByText(/success/i)).toBeOnTheScreen()
    })
  })
})
```

## Testing with Custom Storage

```tsx
import { fireEvent, screen, waitFor } from "@testing-library/react-native"
import { renderWithStellar } from "@use-stellar/react-native/test-utils"
import { createInMemoryStorage, StellarProvider } from "@use-stellar/react-native"

it("restores session across app restart", async () => {
  const storage = createInMemoryStorage()

  const { rerender } = await renderWithStellar(<MyComponent />, {
    providerProps: {
      autoConnect: true,
      storage,
    },
  })

  // Connect wallet
  await fireEvent.press(screen.getByText(/connect/i))
  await waitFor(() => {
    expect(screen.getByText(/connected/i)).toBeOnTheScreen()
  })

  // Simulate app restart
  await rerender(
    <StellarProvider network="testnet" autoConnect storage={storage}>
      <MyComponent />
    </StellarProvider>
  )

  // Verify session restored
  expect(screen.getByText(/connected/i)).toBeOnTheScreen()
})
```

## Mocking Horizon and Soroban

The helpers mock device modules, not the network. `renderWithStellar` renders the real `StellarProvider`, so Horizon and Soroban RPC calls go wherever your provider points. Mock them in your tests, for example by replacing the SDK's server classes:

```tsx
import { Horizon } from "@stellar/stellar-sdk"

const loadAccount = jest.spyOn(Horizon.Server.prototype, "loadAccount")

beforeEach(() => {
  loadAccount.mockRejectedValue(new Error("no network in tests"))
})
```

Use testnet values in fixtures, never mainnet accounts.

## See Also

- [Installation & Polyfills](./installation.md) — set up your environment
- [Provider Props](./provider-props.md) — configure the provider
- [@use-stellar/react-native/test-utils source](../../packages/react-native/TEST-UTILS.md)
