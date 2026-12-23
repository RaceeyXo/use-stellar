import { stripTrailingSlashes } from "./url"

describe("stripTrailingSlashes", () => {
  it("removes every trailing slash and nothing else", () => {
    expect(stripTrailingSlashes("https://testanchor.stellar.org/sep12/")).toBe(
      "https://testanchor.stellar.org/sep12"
    )
    expect(stripTrailingSlashes("https://testanchor.stellar.org/sep38///")).toBe(
      "https://testanchor.stellar.org/sep38"
    )
    expect(stripTrailingSlashes("https://testanchor.stellar.org/a/b")).toBe(
      "https://testanchor.stellar.org/a/b"
    )
    expect(stripTrailingSlashes("///")).toBe("")
    expect(stripTrailingSlashes("")).toBe("")
  })

  it("stays fast on input made of many slashes", () => {
    const hostile = "https://x" + "/".repeat(100_000) + "a"
    const start = Date.now()
    expect(stripTrailingSlashes(hostile)).toBe(hostile)
    expect(Date.now() - start).toBeLessThan(100)
  })
})
