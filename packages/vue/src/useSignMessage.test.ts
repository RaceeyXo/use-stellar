import { Keypair } from "@stellar/stellar-sdk"
import {
  messageHash,
  registerWalletAdapter,
  verifyMessage,
  WalletAdapterError,
  type WalletAdapter,
  type WalletState,
} from "use-stellar/core"
import { createStellarTestHarness, type StellarTestHarness } from "./test-utils"
import { useSignMessage } from "./useSignMessage"

const signer = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 7))
const ADDRESS = signer.publicKey()
const MESSAGE = "example.com wants you to sign in.\nNonce: 5d1e"

let signImpl: jest.Mock<Promise<string>, [string, { address: string }]>

function adapter(type: string, canSign: boolean): WalletAdapter {
  return {
    metadata: { type, name: `Test ${type}`, supported: true },
    isAvailable: async () => true,
    connect: async () => {
      throw new Error("not used")
    },
    getNetworkDetails: async () => {
      throw new Error("not used")
    },
    signTransaction: async xdr => xdr,
    ...(canSign
      ? {
          signMessage: (message: string, options: { address: string }) =>
            signImpl(message, options),
        }
      : {}),
  } as WalletAdapter
}

registerWalletAdapter(adapter("vue-sep53-signer", true), { override: true })
registerWalletAdapter(adapter("vue-sep53-nosign", false), { override: true })

const harnesses: StellarTestHarness[] = []
function harness(wallet?: string): StellarTestHarness {
  const h = createStellarTestHarness({ network: "testnet" })
  if (wallet) {
    h.runtime.setWallet({
      connected: true,
      connecting: false,
      address: ADDRESS,
      network: "testnet",
      wallet,
      walletName: wallet,
      error: null,
      walletNetwork: "testnet",
      walletNetworkPassphrase: h.runtime.networkConfig.networkPassphrase,
    } as WalletState)
  }
  harnesses.push(h)
  return h
}

beforeEach(() => {
  signImpl = jest.fn(async (message: string, _options: { address: string }) =>
    Buffer.from(signer.sign(Buffer.from(messageHash(message)))).toString("base64")
  )
})
afterEach(() => {
  for (const h of harnesses.splice(0)) h.dispose()
})

test("signs a message that verifyMessage accepts", async () => {
  const result = harness("vue-sep53-signer").run(() => useSignMessage())

  const signed = await result.signMessage(MESSAGE)

  expect(signed).toEqual({ message: MESSAGE, address: ADDRESS, signature: expect.any(String) })
  expect(verifyMessage(signed!)).toBe(true)
  expect(verifyMessage({ ...signed!, message: `${MESSAGE}!` })).toBe(false)
  expect(result.result.value).toEqual(signed)
  expect(result.error.value).toBeNull()
  expect(result.loading.value).toBe(false)
  expect(signImpl).toHaveBeenCalledWith(MESSAGE, expect.objectContaining({ address: ADDRESS }))
})

test("gives WALLET_UNSUPPORTED when the wallet cannot sign messages", async () => {
  const result = harness("vue-sep53-nosign").run(() => useSignMessage())

  await expect(result.signMessage(MESSAGE)).resolves.toBeNull()
  expect(result.error.value?.code).toBe("WALLET_UNSUPPORTED")
})

test("gives WALLET_NOT_CONNECTED without a wallet", async () => {
  const result = harness().run(() => useSignMessage())

  await expect(result.signMessage(MESSAGE)).resolves.toBeNull()
  expect(result.error.value?.code).toBe("WALLET_NOT_CONNECTED")
})

test("maps a rejected prompt to the same code as React", async () => {
  signImpl.mockRejectedValue(new WalletAdapterError("wallet_access_rejected", "User declined."))
  const result = harness("vue-sep53-signer").run(() => useSignMessage())

  await expect(result.signMessage(MESSAGE)).resolves.toBeNull()
  expect(result.error.value?.code).toBe("WALLET_REQUEST_REJECTED")
})

test("drops a result that arrives after unmount", async () => {
  let finish!: (signature: string) => void
  signImpl.mockReturnValue(new Promise(resolve => (finish = resolve)))
  const h = harness("vue-sep53-signer")
  const result = h.run(() => useSignMessage())

  const pending = result.signMessage(MESSAGE)
  h.dispose()
  finish("c2lnbmF0dXJl")
  await pending

  expect(result.result.value).toBeNull()
})

test("reset clears the result and the error", async () => {
  const result = harness("vue-sep53-signer").run(() => useSignMessage())
  await result.signMessage(MESSAGE)

  result.reset()
  expect(result.result.value).toBeNull()
  expect(result.error.value).toBeNull()
  expect(result.loading.value).toBe(false)
})
