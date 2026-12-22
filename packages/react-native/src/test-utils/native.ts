/**
 * Points React Native's `AppState` and `Linking` at the test-utils mocks.
 *
 * The library reads `AppState` and `Linking` from `react-native` when it
 * needs them, so replacing the two properties on the module object is enough
 * for `setAppState`, `openUrl`, `emitUrl` and the rest to drive the code under
 * test. Call it once from a Jest setup file (`setupFilesAfterEnv`).
 *
 * This deliberately does not use `jest.mock("react-native", factory)`: such a
 * factory would load these test utilities, which import `react-native`
 * themselves, and Jest would re-enter the factory.
 *
 * Returns a function that puts the original properties back.
 */
import mockAppState from "./mocks/AppState"
import mockLinking from "./mocks/Linking"

type ModuleObject = Record<string, unknown>

export function installReactNativeMocks(reactNative?: ModuleObject): () => void {
  // `require`, not `import`: a bundled `import * as` is a copy of the module's
  // exports, and changing a copy would not reach the library's own import.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const target = reactNative ?? (require("react-native") as ModuleObject)
  const replaced: Array<[string, PropertyDescriptor | undefined]> = []
  for (const [key, mock] of [
    ["AppState", mockAppState],
    ["Linking", mockLinking],
  ] as const) {
    replaced.push([key, Object.getOwnPropertyDescriptor(target, key)])
    Object.defineProperty(target, key, {
      value: mock,
      configurable: true,
      enumerable: true,
      writable: true,
    })
  }
  return () => {
    for (const [key, descriptor] of replaced) {
      if (descriptor) Object.defineProperty(target, key, descriptor)
      else delete target[key]
    }
  }
}
