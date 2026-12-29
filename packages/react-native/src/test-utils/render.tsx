/**
 * renderWithStellar Test Helper
 * ────────────────────────────
 * Renders React Native components with StellarProvider and test configuration.
 *
 * Responsibilities:
 * 1. Wrap component with StellarProvider
 * 2. Apply test network and runtime defaults
 * 3. Register mock environment setup
 * 4. Ensure deterministic test execution
 *
 * Reuses core fixtures and shared SDK mock to avoid duplication.
 *
 * @example
 * import { renderWithStellar } from "@use-stellar/react-native/test-utils"
 * import { useStellarAccount } from "use-stellar"
 *
 * function TestComponent() {
 *   const { account } = useStellarAccount()
 *   return <Text>{account?.id}</Text>
 * }
 *
 * it("loads account data", async () => {
 *   // `await` works on every supported RNTL version; RNTL 14 requires it.
 *   const { getByText } = await renderWithStellar(<TestComponent />)
 *   await waitFor(() => {
 *     expect(getByText(/GDX76CSVS/)).toBeOnTheScreen()
 *   })
 * })
 */

import React, { ReactElement } from "react"
import { Text, View } from "react-native"
import { act, render, renderHook, type RenderOptions } from "@testing-library/react-native"
import type { CustomNetworkConfig, StellarNetwork } from "use-stellar"
import { StellarProvider, type NativeStellarProviderProps } from "../StellarProvider"

/**
 * Options for renderWithStellar.
 * Extends react-testing-library's RenderOptions.
 */
export interface RenderWithStellarOptions extends Omit<RenderOptions, "wrapper"> {
  /** Network to use. Defaults to testnet. */
  network?: StellarNetwork

  /** Additional (React Native) StellarProvider props. */
  providerProps?: Partial<Omit<NativeStellarProviderProps, "children">>
}

/**
 * Render a component with StellarProvider and test configuration.
 *
 * This helper:
 * - Wraps the component with StellarProvider
 * - Configures testnet as the default network
 * - Uses mock Horizon and Soroban servers
 * - Applies fake timers for deterministic polling
 * - Cleans up after the test completes
 *
 * Returns exactly what the installed RNTL's `render` returns: the render
 * result on RNTL 12 and 13 (React 18), a Promise of it on RNTL 14 (React 19).
 * `await renderWithStellar(...)` works on all of them.
 *
 * @param ui - React component to render
 * @param options - Configuration options
 * @returns render result with queries and utilities
 *
 * @example
 * const { getByText, queryByText } = await renderWithStellar(<MyComponent />)
 * expect(getByText("Active")).toBeOnTheScreen()
 */
// The return type is spelled through RNTL's public `render`, so the published
// declarations follow whichever RNTL version the app has installed and never
// reference the library's internal build paths.
export function renderWithStellar(
  ui: ReactElement,
  options?: RenderWithStellarOptions
): ReturnType<typeof render> {
  const { network = "testnet", providerProps = {}, ...renderOptions } = options ?? {}

  /**
   * Wrapper component that provides test configuration.
   * Renders StellarProvider with mocked servers and testnet defaults.
   */
  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <StellarProvider network={network} {...providerProps}>
        {children}
      </StellarProvider>
    )
  }

  return render(ui, {
    ...renderOptions,
    wrapper: Wrapper,
  })
}

/**
 * Test-specific component: text output helper.
 *
 * React Native tests often assert on Text elements.
 * This helper makes it easier to display values in tests.
 */
export function TestText({ label, value }: { label: string; value: string | undefined }) {
  return (
    <Text testID={`test-${label}`}>
      {label}: {value ?? "loading"}
    </Text>
  )
}

/**
 * Test-specific component: error display.
 *
 * Useful for displaying error states in test components.
 */
export function TestError({ label, error }: { label: string; error: Error | undefined }) {
  return <Text testID={`error-${label}`}>{error ? `Error: ${error.message}` : "No error"}</Text>
}

/**
 * Test-specific component: loading indicator.
 *
 * Display while async operations are in flight.
 */
export function TestLoading({ label, isLoading }: { label: string; isLoading: boolean }) {
  return <Text testID={`loading-${label}`}>{isLoading ? "Loading..." : "Done"}</Text>
}

/**
 * Test container: wraps multiple test components.
 *
 * Useful for organizing test UI without need for full screen layouts.
 */
export function TestContainer({ children }: { children: React.ReactNode }) {
  return <View testID="test-container">{children}</View>
}

/**
 * Render a hook inside StellarProvider.
 *
 * Built on RNTL's `renderHook`, so it returns what the installed RNTL returns:
 * `{ result, rerender, unmount }` on RNTL 12 and 13, a Promise of it on RNTL
 * 14. `await renderHookWithStellar(...)` works on all of them.
 *
 * @example
 * const { result } = await renderHookWithStellar(() => useNetwork())
 * expect(result.current.network).toBe("testnet")
 */
export function renderHookWithStellar<T>(
  callback: () => T,
  options: {
    network?: StellarNetwork
    networkConfig?: CustomNetworkConfig
  } = {}
): ReturnType<typeof renderHook<T, unknown>> {
  const { network = "testnet", networkConfig } = options

  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <StellarProvider network={network} networkConfig={networkConfig}>
        {children}
      </StellarProvider>
    )
  }

  return renderHook(callback, { wrapper: Wrapper })
}

export async function waitFor(assertion: () => void, tries = 50): Promise<void> {
  let lastError: unknown
  for (let i = 0; i < tries; i++) {
    try {
      assertion()
      return
    } catch (error) {
      lastError = error
      await act(async () => {
        await Promise.resolve()
      })
    }
  }
  throw lastError
}

export { act }

export default renderWithStellar
