import { encodeMuxedContractAddress, StrKey } from "@stellar/stellar-sdk"
import { isValidContractId } from "../queries/soroban"
import {
  baseContractAddress,
  isValidMuxedContractAddress,
  parseMuxedContractAddress,
  toMuxedContractAddress,
} from "./muxedContract"

const CONTRACT_ID = "CA3D5KRYM6CB7OWQ6TWYRR3Z4T7GNZLKERYNZGGA5SOAOPIFY6YQGAXE"
const ACCOUNT = "GCQXGSYENBXMSLQ6ZEUTKI472VRITITZXTWEQBOOLMBWD347CPC3XLZ5"
const U64_MAX = "18446744073709551615"

describe("muxed contract (W...) addresses (#740)", () => {
  it("builds the same W... address as the SDK, for small and maximal IDs", () => {
    for (const id of ["0", "12345", U64_MAX]) {
      expect(toMuxedContractAddress(CONTRACT_ID, id)).toBe(
        encodeMuxedContractAddress(CONTRACT_ID, id)
      )
    }
    expect(toMuxedContractAddress(CONTRACT_ID, 12345n)).toBe(
      toMuxedContractAddress(CONTRACT_ID, 12345)
    )
  })

  it("splits a W... address back into its contract and ID", () => {
    const address = encodeMuxedContractAddress(CONTRACT_ID, U64_MAX)
    expect(address).toMatch(/^W/)
    expect(parseMuxedContractAddress(address)).toEqual({ contractId: CONTRACT_ID, id: U64_MAX })
  })

  it("accepts a valid W... address and rejects a corrupted one, by the SDK's StrKey", () => {
    const address = toMuxedContractAddress(CONTRACT_ID, "7")
    expect(isValidMuxedContractAddress(address)).toBe(true)
    expect(StrKey.isValidMuxedContract(address)).toBe(true)
    const corrupted = address.slice(0, -1) + (address.endsWith("A") ? "B" : "A")
    expect(isValidMuxedContractAddress(corrupted)).toBe(false)
    for (const other of [CONTRACT_ID, ACCOUNT, "", "W", 42, null]) {
      expect(isValidMuxedContractAddress(other)).toBe(false)
    }
  })

  it("keeps isValidContractId to C... addresses only", () => {
    expect(isValidContractId(toMuxedContractAddress(CONTRACT_ID, "7"))).toBe(false)
    expect(isValidContractId(CONTRACT_ID)).toBe(true)
  })

  it("rejects an ID outside u64 and an invalid contract with VALIDATION_ERROR", () => {
    for (const id of ["18446744073709551616", "-1", "1.5", "abc", -1, 2 ** 60]) {
      expect(() => toMuxedContractAddress(CONTRACT_ID, id)).toThrow(
        expect.objectContaining({ code: "VALIDATION_ERROR" })
      )
    }
    expect(() => toMuxedContractAddress(ACCOUNT, "1")).toThrow(
      expect.objectContaining({ code: "VALIDATION_ERROR" })
    )
    expect(() => parseMuxedContractAddress(CONTRACT_ID)).toThrow(
      expect.objectContaining({ code: "VALIDATION_ERROR" })
    )
  })

  it("maps a W... address to its contract and leaves other addresses alone", () => {
    expect(baseContractAddress(toMuxedContractAddress(CONTRACT_ID, "9"))).toBe(CONTRACT_ID)
    expect(baseContractAddress(CONTRACT_ID)).toBe(CONTRACT_ID)
    expect(baseContractAddress(ACCOUNT)).toBe(ACCOUNT)
  })
})
