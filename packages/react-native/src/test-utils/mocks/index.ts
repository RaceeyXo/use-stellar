/**
 * React Native Mock Modules
 * ──────────────────────────
 * Central export point for all test mocks and helpers.
 *
 * Tests import helpers from here:
 *
 * @example
 * import { setAppState, setOnline, openUrl } from "@use-stellar/react-native/test-utils/mocks"
 */

// AppState helpers
export { setAppState, getAppState, getAppStateListenerCount, resetAppStateMock } from "./AppState"
export type {} from "./AppState"

// NetInfo helpers
export { setOnline, getNetInfoState, getNetInfoListenerCount, resetNetInfoMock } from "./NetInfo"
export type { NetInfoState } from "./NetInfo"

// AsyncStorage helpers
export {
  getAsyncStorageMap,
  getAsyncStorageValue,
  setAsyncStorageValue,
  resetAsyncStorageMock,
} from "./AsyncStorage"

// Linking helpers
export {
  openUrl,
  getOpenedUrls,
  setLinkingSuccess,
  getLastOpenedUrl,
  emitUrl,
  setInitialUrl,
  getLinkingListenerCount,
  resetLinkingMock,
} from "./Linking"

// WalletConnect helpers
export {
  setWalletConnectConnected,
  isWalletConnectConnected,
  getWalletConnectSession,
  signWithWalletConnect,
  resetWalletConnectMock,
} from "./WalletConnect"
export type { MockWalletConnectSession } from "./WalletConnect"

// WalletConnect wallet adapter bridge (signs through the mocked client)
export {
  createMockWalletConnectAdapter,
  registerMockWalletConnectAdapter,
} from "./WalletConnectAdapter"
export type { MockWalletConnectAdapterHandle } from "./WalletConnectAdapter"

// Runtime reset
export { resetAllMocks } from "./runtime"

// The mock modules themselves. An app's Jest setup points its own imports at
// these (see docs/react-native/testing.md), so the helpers above drive the
// same instances the code under test uses.
export { default as mockAppState } from "./AppState"
export { default as mockLinking } from "./Linking"
export { default as mockNetInfo } from "./NetInfo"
export { default as mockAsyncStorage } from "./AsyncStorage"
export { default as mockWalletConnectClient } from "./WalletConnect"
export { MOCK_WALLET_CONNECT_ADDRESS } from "./WalletConnectAdapter"
