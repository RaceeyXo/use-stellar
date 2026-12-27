/**
 * CAP-67 / CAP-84 muxed recipients on Stellar Asset Contract events (#740),
 * decoded from real ScVals: only the RPC transport is stubbed.
 */
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk"
import { toMuxedContractAddress } from "../utils/muxedContract"
import { createContractEventPoller } from "./contractEventPoller"

const mockEvents: unknown[][] = []

jest.mock("@stellar/stellar-sdk", () => {
  const actual = jest.requireActual("../../node_modules/@stellar/stellar-sdk/lib/cjs/index.js")
  class MockServer {
    async getLatestLedger() {
      return { sequence: 1000 }
    }
    async getEvents() {
      return { events: mockEvents.shift() ?? [], latestLedger: 1001 }
    }
  }
  return { ...actual, rpc: { ...actual.rpc, Server: MockServer } }
})

const SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
const SENDER = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const EXCHANGE = "CA3D5KRYM6CB7OWQ6TWYRR3Z4T7GNZLKERYNZGGA5SOAOPIFY6YQGAXE"
const ASSET = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"

const networkConfig = {
  sorobanUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
}

function muxedData(toMuxedId: xdr.ScVal): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("amount"),
      val: nativeToScVal(5n, { type: "i128" }),
    }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("to_muxed_id"), val: toMuxedId }),
  ])
}

function event(id: string, topic: xdr.ScVal[], value: xdr.ScVal) {
  return {
    id,
    contractId: SAC,
    ledger: 1001,
    ledgerClosedAt: "2026-12-24T00:00:00Z",
    pagingToken: id,
    topic,
    value,
  }
}

const sym = (name: string) => xdr.ScVal.scvSymbol(name)
const addr = (address: string) => new Address(address).toScVal()
const u64 = (id: bigint) => nativeToScVal(id, { type: "u64" })

async function poll(events: unknown[]) {
  mockEvents.push(events)
  const poller = createContractEventPoller(networkConfig, { contractIds: [SAC], interval: 60_000 })
  poller.start()
  for (let i = 0; i < 20 && poller.getSnapshot().events.length === 0; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  poller.stop()
  return poller.getSnapshot().events
}

describe("contract events with a muxed recipient (#740)", () => {
  it("reports the W... address for a transfer to a muxed contract", async () => {
    const [transfer] = await poll([
      event(
        "1",
        [sym("transfer"), addr(SENDER), addr(EXCHANGE), xdr.ScVal.scvString(ASSET)],
        muxedData(u64(4242n))
      ),
    ])
    expect(transfer.topics[2]).toBe(EXCHANGE)
    expect(transfer.muxedTo).toEqual({
      address: toMuxedContractAddress(EXCHANGE, "4242"),
      id: "4242",
    })
  })

  it("reports the W... address for a mint to a muxed contract", async () => {
    const [mint] = await poll([
      event("2", [sym("mint"), addr(EXCHANGE), xdr.ScVal.scvString(ASSET)], muxedData(u64(7n))),
    ])
    expect(mint.muxedTo).toEqual({ address: toMuxedContractAddress(EXCHANGE, "7"), id: "7" })
  })

  it("reports an M... address for a transfer to a muxed account", async () => {
    const [transfer] = await poll([
      event(
        "3",
        [sym("transfer"), addr(EXCHANGE), addr(SENDER), xdr.ScVal.scvString(ASSET)],
        muxedData(u64(9n))
      ),
    ])
    expect(transfer.muxedTo?.id).toBe("9")
    expect(transfer.muxedTo?.address).toMatch(/^M/)
    expect(transfer.muxedTo?.address.slice(1, 52)).toBe(SENDER.slice(1, 52))
  })

  it("gives no muxed address for a text memo, a plain amount or another event", async () => {
    const events = await poll([
      event(
        "4",
        [sym("transfer"), addr(SENDER), addr(EXCHANGE)],
        muxedData(xdr.ScVal.scvString("memo"))
      ),
      event(
        "5",
        [sym("transfer"), addr(SENDER), addr(EXCHANGE)],
        nativeToScVal(5n, { type: "i128" })
      ),
      event("6", [sym("approve"), addr(SENDER), addr(EXCHANGE)], muxedData(u64(1n))),
    ])
    expect(events).toHaveLength(3)
    for (const decoded of events) expect(decoded.muxedTo).toBeUndefined()
  })
})
