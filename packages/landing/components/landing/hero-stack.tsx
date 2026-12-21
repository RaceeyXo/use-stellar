"use client"

import { Coins, Cube, PaperPlaneTilt, Stack, Wallet, type Icon } from "@phosphor-icons/react"
import { motion, useInView } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { stackLayers, type StackLayerIcon } from "@/content"
import { usePrefersReducedMotion } from "@/lib/use-reduced-motion"

/*
 * An exploded isometric stack of the library's layers. Original SVG, inspired
 * by VoidZero's hero: a solid block splits into slabs, labels draw out, then
 * each layer lifts and lights up in turn while the ones above it turn to ghosts.
 */

const icons: Record<StackLayerIcon, Icon> = {
  wallet: Wallet,
  send: PaperPlaneTilt,
  coins: Coins,
  contract: Cube,
  provider: Stack,
}

// Geometry, in viewBox units. Isometric: the top face is a 2:1.15 rhombus.
const VIEW_W = 960
const VIEW_H = 520
const CX = VIEW_W / 2
const HALF_W = 150
const HALF_H = HALF_W * Math.tan(Math.PI / 6)
const THICK = 24
const GAP = 38
const TOP = 130
const LIFT = 16

const CYCLE_MS = 2600
const SPLIT_AT_MS = 900

type Phase = "block" | "split"

const spring = { type: "spring", stiffness: 120, damping: 20 } as const

export function HeroStack() {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { amount: 0.3 })
  const reduce = usePrefersReducedMotion()
  const [animatedPhase, setPhase] = useState<Phase>("block")
  const [animatedActive, setActive] = useState<number | null>(null)
  // Reduced motion: the split stack with the first layer lit, no sequence.
  const phase: Phase = reduce ? "split" : animatedPhase
  const active = reduce ? 0 : animatedActive

  // Block, then split, then the first layer lights up.
  useEffect(() => {
    if (reduce || !inView || animatedPhase === "split") return
    const t = setTimeout(() => setPhase("split"), SPLIT_AT_MS)
    return () => clearTimeout(t)
  }, [reduce, inView, animatedPhase])

  // Cycle through layers while the stack is on screen and the tab is visible.
  useEffect(() => {
    if (reduce || !inView || animatedPhase !== "split") return
    const first = setTimeout(() => setActive(a => a ?? 0), 700)
    const timer = setInterval(() => {
      if (document.visibilityState === "visible")
        setActive(a => ((a ?? -1) + 1) % stackLayers.length)
    }, CYCLE_MS)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [reduce, inView, animatedPhase])

  const split = phase === "split"
  const slabY = (i: number) => TOP + i * (split ? THICK + GAP : THICK)
  const current = active === null ? undefined : stackLayers[active]

  return (
    <div
      ref={ref}
      className="relative mx-auto w-full max-w-[960px] overflow-x-clip lg:overflow-visible"
    >
      <motion.svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        // Below lg the side labels are hidden, so the drawing is widened to let the stack itself fill the column.
        className="relative left-1/2 w-[230%] max-w-none -translate-x-1/2 overflow-visible sm:w-[170%] lg:left-0 lg:w-full lg:translate-x-0"
        role="img"
        aria-label={`use-stellar, layer by layer: ${stackLayers.map(l => l.hook).join(", ")}.`}
        initial={{ opacity: 0, y: 24 }}
        animate={inView || reduce ? { opacity: 1, y: 0 } : undefined}
        transition={reduce ? { duration: 0 } : { duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      >
        <defs>
          <linearGradient id="slab-active" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#1f37c0" />
            <stop offset="0.55" stopColor="#4d67f0" />
            <stop offset="1" stopColor="#a9b7ff" />
          </linearGradient>
        </defs>

        {/* Leader lines: drawn once the stack splits. */}
        {stackLayers.map((layer, i) => {
          const y = slabY(i) + THICK / 2
          const left = i % 2 === 0
          const [x1, x2] = left
            ? [CX - HALF_W - 190, CX - HALF_W - 14]
            : [CX + HALF_W + 14, CX + HALF_W + 190]
          const on = active === i
          return (
            <motion.line
              key={layer.hook}
              x1={left ? x1 : x2}
              x2={left ? x2 : x1}
              y1={y}
              y2={y}
              // Solid, not a gradient: a bounding-box gradient on a zero-height line renders nothing.
              stroke={on ? "#2a46e0" : "#b8b8c2"}
              strokeWidth={on ? 1.5 : 1}
              strokeDasharray={on ? undefined : "2 4"}
              // Grows outward from the slab. (pathLength would overwrite the dotted dasharray.)
              style={{ transformBox: "fill-box", transformOrigin: left ? "right" : "left" }}
              initial={{ scaleX: 0, opacity: 0 }}
              animate={split ? { scaleX: 1, opacity: 1 } : { scaleX: 0, opacity: 0 }}
              transition={{ duration: 0.6, delay: split && active === null ? 0.25 + i * 0.08 : 0 }}
              className="hidden lg:block"
            />
          )
        })}

        {/* Painter's order: bottom slab first. */}
        {stackLayers
          .map((layer, i) => ({ layer, i }))
          .reverse()
          .map(({ layer, i }) => (
            <Slab
              key={layer.hook}
              y={slabY(i) - (active === i ? LIFT : 0)}
              state={
                active === null ? "idle" : i === active ? "active" : i < active ? "ghost" : "idle"
              }
              seam={!split && i < stackLayers.length - 1}
              icon={icons[layer.icon]}
            />
          ))}
      </motion.svg>

      {/* Labels sit over the SVG at the same coordinates as their leader lines. */}
      <ul aria-hidden className="hidden lg:block">
        {stackLayers.map((layer, i) => {
          const left = i % 2 === 0
          const on = active === i
          const edge = ((left ? CX - HALF_W - 190 : VIEW_W - (CX + HALF_W + 190)) / VIEW_W) * 100
          return (
            <motion.li
              key={layer.hook}
              className={`absolute flex -translate-y-1/2 flex-col ${left ? "items-end" : "items-start"}`}
              style={{
                top: `${((slabY(i) + THICK / 2) / VIEW_H) * 100}%`,
                [left ? "right" : "left"]: `${100 - edge}%`,
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: split ? 1 : 0 }}
              transition={{ duration: 0.4, delay: split && active === null ? 0.5 + i * 0.08 : 0 }}
            >
              <span
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition-colors duration-300 ${
                  on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-soft"
                }`}
              >
                {layer.hook}
              </span>
              <motion.span
                className="absolute top-full mt-1.5 text-[13px] whitespace-nowrap text-muted"
                animate={{ opacity: on ? 1 : 0, y: on ? 0 : -4 }}
                transition={{ duration: 0.3 }}
              >
                {layer.caption}
              </motion.span>
            </motion.li>
          )
        })}
      </ul>

      {/* Small screens: no room for side labels, so the active layer is named below. */}
      <p className="h-6 text-center text-sm text-muted lg:hidden" aria-hidden>
        {current && (
          <>
            <code className="font-mono text-ink">{current.hook}</code> {current.caption}
          </>
        )}
      </p>
    </div>
  )
}

type SlabProps = {
  y: number
  state: "idle" | "active" | "ghost"
  /** Dashed seam under the slab while the stack is still one block. */
  seam: boolean
  icon: Icon
}

function Slab({ y, state, seam, icon: Glyph }: SlabProps) {
  const active = state === "active"
  const ghost = state === "ghost"
  const stroke = active ? "#2a46e0" : "#0c0c10"

  return (
    <motion.g
      initial={false}
      animate={{ y, opacity: ghost ? 0.55 : 1 }}
      transition={spring}
      style={{ filter: active ? "drop-shadow(0 14px 22px rgb(42 70 224 / 0.28))" : "none" }}
    >
      {/* Sides */}
      <path
        d={rounded([
          [CX - HALF_W, 0],
          [CX - HALF_W, THICK],
          [CX, HALF_H + THICK],
          [CX + HALF_W, THICK],
          [CX + HALF_W, 0],
          [CX, HALF_H],
        ])}
        fill={active ? "url(#slab-active)" : ghost ? "transparent" : "#f7f7f9"}
        stroke={stroke}
        strokeWidth={1.25}
        strokeDasharray={ghost ? "3 4" : undefined}
        className="transition-[fill] duration-300"
      />
      {seam && (
        <path
          d={`M${CX - HALF_W} ${THICK} L${CX} ${HALF_H + THICK} L${CX + HALF_W} ${THICK}`}
          fill="none"
          stroke="#f7f7f9"
          strokeWidth={2}
          strokeDasharray="3 4"
        />
      )}
      {/* Top face */}
      <path
        d={rounded([
          [CX, -HALF_H],
          [CX + HALF_W, 0],
          [CX, HALF_H],
          [CX - HALF_W, 0],
        ])}
        fill={ghost ? "transparent" : "#ffffff"}
        stroke={stroke}
        strokeWidth={1.25}
        strokeDasharray={ghost ? "3 4" : undefined}
      />
      {/* The layer's glyph, laid flat on the top face. */}
      <motion.g
        transform={`matrix(0.866 0.5 -0.866 0.5 ${CX} 0)`}
        initial={false}
        animate={{ opacity: active ? 1 : 0 }}
        transition={{ duration: 0.3 }}
      >
        <Glyph x={-30} y={-30} size={60} weight="duotone" color="#2a46e0" />
      </motion.g>
    </motion.g>
  )
}

/** A closed polygon path with softly rounded corners. */
function rounded(points: [number, number][], r = 10) {
  const n = points.length
  let d = ""
  for (let i = 0; i < n; i++) {
    const [px, py] = points[(i - 1 + n) % n]
    const [x, y] = points[i]
    const [nx, ny] = points[(i + 1) % n]
    const a = toward(x, y, px, py, r)
    const b = toward(x, y, nx, ny, r)
    d += `${i === 0 ? "M" : "L"}${a[0].toFixed(1)} ${a[1].toFixed(1)} Q${x} ${y} ${b[0].toFixed(1)} ${b[1].toFixed(1)} `
  }
  return `${d}Z`
}

function toward(x: number, y: number, tx: number, ty: number, dist: number): [number, number] {
  const len = Math.hypot(tx - x, ty - y)
  const t = Math.min(dist, len / 2) / len
  return [x + (tx - x) * t, y + (ty - y) * t]
}
