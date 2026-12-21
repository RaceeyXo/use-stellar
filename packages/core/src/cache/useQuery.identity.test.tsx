import { act, renderHook, waitFor } from "@testing-library/react"
import { QueryStore } from "./store"
import { useQuery } from "./useQuery"

/**
 * After a key switch, the hook's state still holds the previous key's
 * snapshot until its effects run. That snapshot must never be returned for
 * the new key, not even for one render.
 */
it("never returns one key's data for another key, even for one render", async () => {
  const store = new QueryStore()
  store.setData(["balance", "A"], "A's data")
  const seen: Array<[string, unknown]> = []
  const { result, rerender } = renderHook(
    ({ id }) => {
      const query = useQuery<string>({
        queryKey: ["balance", id],
        queryFn: async () => `${id}'s data`,
        store,
        staleTime: 60_000,
      })
      seen.push([id, query.data])
      return query
    },
    { initialProps: { id: "A" } }
  )
  expect(result.current.data).toBe("A's data")

  rerender({ id: "B" })
  await waitFor(() => expect(result.current.data).toBe("B's data"))
  expect(seen.filter(([id, data]) => id === "B" && data === "A's data")).toEqual([])

  // Switching back to a cached key shows its data straight away.
  rerender({ id: "A" })
  expect(result.current.data).toBe("A's data")
})

it("reports loading, not stale data, on the first render after a switch", () => {
  const store = new QueryStore()
  store.setData(["balance", "A"], "A's data")
  const { result, rerender } = renderHook(
    ({ id }) =>
      useQuery<string>({
        queryKey: ["balance", id],
        queryFn: () => new Promise<string>(() => {}),
        store,
        staleTime: 60_000,
      }),
    { initialProps: { id: "A" } }
  )
  act(() => rerender({ id: "B" }))
  expect(result.current.data).toBeNull()
  expect(result.current.loading).toBe(true)
})
