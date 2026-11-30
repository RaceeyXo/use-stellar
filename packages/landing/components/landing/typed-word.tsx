"use client"

import { useEffect, useState } from "react"
import { usePrefersReducedMotion } from "@/lib/use-reduced-motion"

const TYPE_MS = 70
const DELETE_MS = 35
const HOLD_MS = 1900

/**
 * Types each word, holds, deletes, moves on. It sits on its own line with a
 * fixed height, so nothing else in the headline moves while it types.
 * Decorative: the heading carries the first word for assistive tech.
 */
export function TypedWord({ words }: { words: string[] }) {
  const reduce = usePrefersReducedMotion()
  const [index, setIndex] = useState(0)
  const [length, setLength] = useState(words[0].length)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (reduce) return
    const word = words[index]
    let delay = deleting ? DELETE_MS : TYPE_MS
    if (!deleting && length === word.length) delay = HOLD_MS

    const t = setTimeout(() => {
      if (!deleting && length === word.length) setDeleting(true)
      else if (deleting && length === 0) {
        setDeleting(false)
        setIndex((i) => (i + 1) % words.length)
      } else setLength((n) => n + (deleting ? -1 : 1))
    }, delay)
    return () => clearTimeout(t)
  }, [reduce, words, index, length, deleting])

  return (
    <span className="block min-h-[1.04em] whitespace-nowrap text-accent" aria-hidden>
      {words[index].slice(0, length)}
      <span className="ml-[0.04em] inline-block h-[0.82em] w-[0.06em] translate-y-[0.08em] animate-caret bg-accent" />
    </span>
  )
}
