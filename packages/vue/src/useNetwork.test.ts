import { watch } from "vue"
import * as core from "use-stellar/core"
import { NETWORK_CONFIGS, type WalletState } from "use-stellar/core"
import { createStellarTestHarness, type StellarTestHarness } from "./test-utils"
import { useBalance } from "./useBalance"
import { useContractEvents } from "./useContractEvents"
import { useNetwork } from "./useNetwork"
import { useSendPayment } from "./useSendPayment"
import { useSorobanContract } from "./useSorobanContract"
import { useStreamPayments } from "./useStreamPayments"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  fetchAccount: jest.fn(),
  sendPayment: jest.fn(),
  simulateContractCall: jest.fn(),
  createContractEventPoller: jest.fn(),
  createPaymentStream: jest.fn(),
  onlineManager: { isOnline: jest.fn(() => true) },
}))

const fetchAccount = core.fetchAccount as jest.MockedFunction<typeof core.fetchAccount>
const sendPayment = core.sendPayment as jest.MockedFunction<typeof core.sendPayment>
const simulateContractCall = core.simulateContractCall as jest.Mock
const createContractEventPoller = core.createContractEventPoller as jest.Mock
const createPaymentStream = core.createPaymentStream as jest.Mock
const CONTRACT_ID = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
const ADDRESS = "GDWT6V543ZVXYNECWWUZ34ZHLJJ6OHGQXVYXJWD6WP7NOF65BT7GSUU5"
const harnesses: StellarTestHarness[] = []

function harness(): StellarTestHarness {
  const created = createStellarTestHarness({ network: "testnet" })
  harnesses.push(created)
  return created
}

function connectedWallet(passphrase: string): WalletState {
  return {
    connected: true,
    connecting: false,
    address: ADDRESS,
    network: "testnet",
    wallet: "freighter",
    walletName: "Freighter",
    error: null,
    walletNetwork: "testnet",
    walletNetworkPassphrase: passphrase,
  }
}

async function flush(): Promise<void> {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

beforeEach(() => {
  fetchAccount.mockImplementation(async (_network, { address }) => ({
    address,
    sequence: "1",
    balances: [{ asset: "XLM", balance: "100.0000000" }],
    subentryCount: 0,
    thresholds: { lowThreshold: 1, medThreshold: 1, highThreshold: 1 },
    signers: [],
  }))
})

afterEach(() => {
  for (const item of harnesses.splice(0)) {
    item.dispose()
    item.runtime.queryStore.clear()
  }
})

test("exposes the installed network as read-only refs", () => {
  const { network, networkConfig, isTestnet, isMainnet } = harness().run(() => useNetwork())
  expect(network.value).toBe("testnet")
  expect(networkConfig.value).toEqual(NETWORK_CONFIGS.testnet)
  expect(isTestnet.value).toBe(true)
  expect(isMainnet.value).toBe(false)
})

test("switchNetwork updates every ref and notifies watchers", async () => {
  const h = harness()
  const result = h.run(() => useNetwork())
  const seen: string[] = []
  h.run(() => watch(result.network, value => seen.push(value)))

  result.switchNetwork("mainnet")
  await flush()

  expect(result.network.value).toBe("mainnet")
  expect(result.networkConfig.value).toEqual(NETWORK_CONFIGS.mainnet)
  expect(result.isMainnet.value).toBe(true)
  expect(result.isTestnet.value).toBe(false)
  expect(h.runtime.network).toBe("mainnet")
  expect(seen).toEqual(["mainnet"])
})

test("a config override applies to that switch only", () => {
  const h = harness()
  const { networkConfig, switchNetwork } = h.run(() => useNetwork())

  switchNetwork("futurenet", { horizonUrl: "https://horizon.futurenet.test" })
  expect(networkConfig.value).toEqual({
    ...NETWORK_CONFIGS.futurenet,
    horizonUrl: "https://horizon.futurenet.test",
  })

  switchNetwork("testnet")
  expect(networkConfig.value).toBe(NETWORK_CONFIGS.testnet)
})

test("an unsupported network throws and leaves the runtime unchanged", () => {
  const h = harness()
  const { network, switchNetwork } = h.run(() => useNetwork())
  expect(() => switchNetwork("custom" as never)).toThrow('unsupported network "custom"')
  expect(network.value).toBe("testnet")
  expect(h.runtime.networkConfig).toBe(NETWORK_CONFIGS.testnet)
})

test("a mounted useBalance refetches from the new Horizon URL after a switch", async () => {
  const h = harness()
  const balance = h.run(() => useBalance({ address: ADDRESS }))
  await flush()
  expect(fetchAccount).toHaveBeenCalledTimes(1)
  expect(fetchAccount).toHaveBeenLastCalledWith(NETWORK_CONFIGS.testnet, { address: ADDRESS })

  h.runtime.switchNetwork("mainnet")
  await flush()

  expect(fetchAccount).toHaveBeenCalledTimes(2)
  expect(fetchAccount).toHaveBeenLastCalledWith(NETWORK_CONFIGS.mainnet, { address: ADDRESS })
  const mainnetKey = core.accountKey(NETWORK_CONFIGS.mainnet.horizonUrl, "mainnet", ADDRESS)
  expect(h.runtime.queryStore.getSnapshot(mainnetKey)?.subscribers).toBe(1)
  expect(balance.balance.value).toBe("100.0000000")
})

test("isMismatch compares the wallet passphrase with the app's", () => {
  const h = harness()
  const { isMismatch, walletNetwork, switchNetwork } = h.run(() => useNetwork())
  expect(isMismatch.value).toBe(false)
  expect(walletNetwork.value).toBeNull()

  h.runtime.setWallet(connectedWallet(NETWORK_CONFIGS.testnet.networkPassphrase))
  expect(walletNetwork.value).toBe("testnet")
  expect(isMismatch.value).toBe(false)

  h.runtime.setWallet(connectedWallet("Test-only different passphrase"))
  expect(isMismatch.value).toBe(true)

  h.runtime.setWallet(connectedWallet(NETWORK_CONFIGS.testnet.networkPassphrase))
  switchNetwork("futurenet")
  expect(isMismatch.value).toBe(true)
})

test("a switch keeps the wallet connected", () => {
  const h = harness()
  h.runtime.setWallet(connectedWallet(NETWORK_CONFIGS.testnet.networkPassphrase))
  h.run(() => useNetwork()).switchNetwork("futurenet")
  expect(h.runtime.wallet.connected).toBe(true)
  expect(h.runtime.wallet.address).toBe(ADDRESS)
  expect(h.runtime.walletAddress.value).toBe(ADDRESS)
})

test("write composables use the network current at call time", async () => {
  sendPayment.mockResolvedValue({ hash: "abc", status: "success" })
  const h = harness()
  h.runtime.setWallet(connectedWallet(NETWORK_CONFIGS.testnet.networkPassphrase))
  // Created before the switch, called after it.
  const { send } = h.run(() => useSendPayment())

  h.runtime.switchNetwork("futurenet")
  await send({ to: ADDRESS, asset: "XLM", amount: "1" })

  expect(sendPayment).toHaveBeenCalledWith(
    expect.objectContaining({ network: "futurenet", networkConfig: NETWORK_CONFIGS.futurenet }),
    expect.anything()
  )
})

// These three read the network outside a query key, so each needs its own
// check that a switch reaches it.
describe("composables that keep a connection or a copy of the config", () => {
  const handle = () => ({
    subscribe: jest.fn(() => () => {}),
    start: jest.fn(),
    stop: jest.fn(),
    close: jest.fn(),
    clear: jest.fn(),
    reconnect: jest.fn(),
  })

  test("useSorobanContract simulates against the new RPC after a switch", async () => {
    simulateContractCall.mockResolvedValue(7)
    const h = harness()
    h.run(() => useSorobanContract({ contractId: CONTRACT_ID, method: "decimals" }))
    await flush()
    expect(simulateContractCall).toHaveBeenLastCalledWith(
      NETWORK_CONFIGS.testnet,
      expect.objectContaining({ contractId: CONTRACT_ID })
    )

    h.runtime.switchNetwork("futurenet")
    await flush()

    expect(simulateContractCall).toHaveBeenCalledTimes(2)
    expect(simulateContractCall).toHaveBeenLastCalledWith(
      NETWORK_CONFIGS.futurenet,
      expect.objectContaining({ contractId: CONTRACT_ID })
    )
  })

  test("useContractEvents restarts its poller on the new RPC after a switch", async () => {
    const pollers = [handle(), handle()]
    createContractEventPoller.mockReturnValueOnce(pollers[0]).mockReturnValueOnce(pollers[1])
    const h = harness()
    h.run(() => useContractEvents({ contractIds: [CONTRACT_ID] }))
    expect(createContractEventPoller).toHaveBeenLastCalledWith(
      { sorobanUrl: NETWORK_CONFIGS.testnet.sorobanUrl },
      expect.anything()
    )

    h.runtime.switchNetwork("futurenet")
    await flush()

    expect(pollers[0].stop).toHaveBeenCalled()
    expect(createContractEventPoller).toHaveBeenLastCalledWith(
      { sorobanUrl: NETWORK_CONFIGS.futurenet.sorobanUrl },
      expect.anything()
    )
    expect(pollers[1].start).toHaveBeenCalled()
  })

  test("useStreamPayments reconnects to the new Horizon after a switch", async () => {
    // The stream only opens in a browser.
    Object.assign(globalThis, { window: globalThis })
    try {
      const streams = [handle(), handle()]
      createPaymentStream.mockReturnValueOnce(streams[0]).mockReturnValueOnce(streams[1])
      const h = harness()
      h.run(() => useStreamPayments({ address: ADDRESS }))
      expect(createPaymentStream).toHaveBeenLastCalledWith(
        expect.objectContaining({ networkConfig: NETWORK_CONFIGS.testnet })
      )

      h.runtime.switchNetwork("futurenet")
      await flush()

      expect(streams[0].close).toHaveBeenCalled()
      expect(createPaymentStream).toHaveBeenLastCalledWith(
        expect.objectContaining({ networkConfig: NETWORK_CONFIGS.futurenet })
      )
      expect(streams[1].start).toHaveBeenCalled()
    } finally {
      Reflect.deleteProperty(globalThis, "window")
    }
  })
})
