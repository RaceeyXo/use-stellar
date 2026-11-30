"use client"

import { useSyncExternalStore } from "react"

const query = "(prefers-reduced-motion: reduce)"

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(query)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

/**
 * True when the visitor asks for reduced motion. Hydration-safe: it reports
 * false while hydrating (matching the server HTML), then the real value.
 * Use this instead of motion's useReducedMotion, which reads the media query
 * on the first client render and breaks hydration for anything derived from it.
 */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}
