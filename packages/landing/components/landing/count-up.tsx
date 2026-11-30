"use client"

import { animate, useInView } from "motion/react"
import { useEffect, useRef } from "react"
import { usePrefersReducedMotion } from "@/lib/use-reduced-motion"

/**
 * Counts the leading number of `value` up from zero the first time it scrolls
 * into view ("28 kB" counts 0 to 28, keeps " kB"). The server renders the
 * final value, so crawlers and no-JS readers see the real number.
 */
export function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, amount: 0.6 })
  const reduce = usePrefersReducedMotion()
  const [, digits = "", rest = value] = value.match(/^(\d+)(.*)$/) ?? []

  useEffect(() => {
    const el = ref.current
    if (!el || !digits || reduce || !inView) return
    const target = Number(digits)
    // Writes straight to the DOM: no React re-render per frame.
    const controls = animate(0, target, {
      duration: 1.2,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (n) => (el.textContent = `${Math.round(n)}${rest}`),
    })
    return () => controls.stop()
  }, [digits, rest, reduce, inView])

  return (
    <span ref={ref} className="tabular-nums">
      {value}
    </span>
  )
}
