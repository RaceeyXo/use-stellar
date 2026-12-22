import {
  installReactNativeMocks,
  mockAppState,
  mockLinking,
  setAppState,
  getOpenedUrls,
  openUrl,
} from "./index"

// #636: an app's Jest setup points react-native's AppState / Linking at the mocks.
describe("installReactNativeMocks", () => {
  it("replaces AppState and Linking on the module object and restores them", async () => {
    const realAppState = { currentState: "active" }
    const realLinking = { openURL: jest.fn() }
    const reactNative: Record<string, unknown> = {}
    // React Native's index defines its members as configurable getters.
    Object.defineProperty(reactNative, "AppState", {
      get: () => realAppState,
      configurable: true,
      enumerable: true,
    })
    Object.defineProperty(reactNative, "Linking", {
      get: () => realLinking,
      configurable: true,
      enumerable: true,
    })

    const restore = installReactNativeMocks(reactNative)
    expect(reactNative.AppState).toBe(mockAppState)
    expect(reactNative.Linking).toBe(mockLinking)

    setAppState("background")
    expect((reactNative.AppState as typeof mockAppState).currentState).toBe("background")
    await openUrl("myapp://sign?requestId=1")
    expect(getOpenedUrls()).toContain("myapp://sign?requestId=1")

    restore()
    expect(reactNative.AppState).toBe(realAppState)
    expect(reactNative.Linking).toBe(realLinking)
  })

  it("removes a property it added on restore", () => {
    const reactNative: Record<string, unknown> = {}
    const restore = installReactNativeMocks(reactNative)
    expect(reactNative.AppState).toBe(mockAppState)
    restore()
    expect("AppState" in reactNative).toBe(false)
  })
})
