/** A value, or a function returning it. Pass a function to make the input reactive. */
export type MaybeGetter<T> = T | (() => T)

export function read<T>(value: MaybeGetter<T>): T {
  return typeof value === "function" ? (value as () => T)() : value
}
