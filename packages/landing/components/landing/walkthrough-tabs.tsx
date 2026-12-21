"use client"

import { BookOpenText, Code } from "@phosphor-icons/react"
import { AnimatePresence, motion } from "motion/react"
import Image from "next/image"
import { useState } from "react"
import { CopyButton } from "@/components/copy-button"
import { usePrefersReducedMotion } from "@/lib/use-reduced-motion"

type Step = { file: string; title: string; caption: string; src: string; html: string }
type View = "code" | "docs"

const views: { id: View; label: string; icon: typeof Code }[] = [
  { id: "code", label: "Code", icon: Code },
  { id: "docs", label: "Docs", icon: BookOpenText },
]

/**
 * A product window with a Code / Docs switch: the three files on one side,
 * the page that documents them on the other.
 */
export function WalkthroughTabs({ steps }: { steps: Step[] }) {
  const reduce = usePrefersReducedMotion()
  const [view, setView] = useState<View>("code")
  const [active, setActive] = useState(0)
  const step = steps[active]

  const fade = reduce
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -8 },
        transition: { duration: 0.25, ease: [0.16, 1, 0.3, 1] as const },
      }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_24px_64px_-40px_rgb(42_70_224/0.45)]">
      {/* Window bar with the view switch. */}
      <div className="flex h-14 items-center justify-center border-b border-line bg-wash">
        <div
          role="tablist"
          aria-label="Window view"
          className="relative flex rounded-lg border border-line bg-white p-1"
        >
          {views.map(({ id, label, icon: Icon }) => {
            const selected = view === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setView(id)}
                className={`relative flex h-8 items-center gap-2 rounded-md px-4 text-sm transition-colors ${
                  selected ? "text-white" : "text-muted hover:text-ink"
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="window-view"
                    className="absolute inset-0 rounded-md bg-ink"
                    transition={
                      reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 32 }
                    }
                  />
                )}
                <Icon size={15} className="relative" />
                <span className="relative">{label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {view === "code" ? (
          <motion.div key="code" {...fade} className="grid md:grid-cols-[260px_1fr]">
            <div
              role="tablist"
              aria-label="Walkthrough files"
              className="flex gap-1 overflow-x-auto border-b border-line p-3 md:flex-col md:border-r md:border-b-0"
            >
              {steps.map((s, i) => {
                const selected = i === active
                return (
                  <button
                    key={s.file}
                    id={`walkthrough-tab-${i}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls="walkthrough-panel"
                    onClick={() => setActive(i)}
                    className={`relative shrink-0 rounded-lg px-4 py-3 text-left transition-colors ${
                      selected ? "bg-accent-wash" : "hover:bg-wash"
                    }`}
                  >
                    <span
                      className={`block text-sm font-medium ${selected ? "text-accent-strong" : ""}`}
                    >
                      {s.title}
                    </span>
                    <span className="mt-0.5 block font-mono text-xs text-muted">{s.caption}</span>
                  </button>
                )
              })}
            </div>

            <figure
              id="walkthrough-panel"
              role="tabpanel"
              aria-labelledby={`walkthrough-tab-${active}`}
              className="code-panel min-h-[23rem] min-w-0"
            >
              <figcaption className="flex h-10 items-center justify-between border-b border-line pr-1.5 pl-5 font-mono text-xs text-muted">
                {step.file}
                <CopyButton text={step.src} />
              </figcaption>
              <AnimatePresence mode="wait" initial={false}>
                {/* Shiki output, highlighted on the server from content.ts. */}
                <motion.div
                  key={step.file}
                  {...fade}
                  dangerouslySetInnerHTML={{ __html: step.html }}
                />
              </AnimatePresence>
            </figure>
          </motion.div>
        ) : (
          <motion.div key="docs" {...fade}>
            <Image
              src="/images/docs-preview.png"
              alt="The use-stellar quickstart page: docs sidebar, an install command and an on-this-page outline."
              width={2880}
              height={1800}
              sizes="(min-width: 1200px) 1100px, 100vw"
              className="h-[23rem] w-full object-cover object-[center_top] md:h-[29rem]"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
