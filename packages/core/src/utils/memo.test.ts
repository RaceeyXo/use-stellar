import { buildMemo } from "./memo"

const HASH = "a".repeat(64)

describe("buildMemo", () => {
  it("builds a text memo from a plain string, as before", () => {
    const memo = buildMemo("order-42")
    expect(memo.type).toBe("text")
    expect(String(memo.value)).toBe("order-42")
  })

  it.each([
    [{ type: "text", value: "order-42" }, "text"],
    [{ type: "id", value: "18446744073709551615" }, "id"],
    [{ type: "hash", value: HASH }, "hash"],
    [{ type: "return", value: HASH }, "return"],
  ] as const)("keeps the %o memo's type", (input, type) => {
    expect(buildMemo(input).type).toBe(type)
  })

  it.each([
    ["a text memo over 28 bytes", "x".repeat(29)],
    ["a 28-character text memo over 28 bytes in UTF-8", "é".repeat(15)],
    ["an id that is not a number", { type: "id", value: "abc" } as const],
    ["an id over uint64", { type: "id", value: "18446744073709551616" } as const],
    ["a hash of the wrong length", { type: "hash", value: "abcd" } as const],
  ])("rejects %s with INVALID_MEMO", (_name, input) => {
    expect(() => buildMemo(input)).toThrow(expect.objectContaining({ code: "INVALID_MEMO" }))
  })

  it("accepts a text memo of exactly 28 bytes", () => {
    expect(buildMemo("x".repeat(28)).type).toBe("text")
  })
})
