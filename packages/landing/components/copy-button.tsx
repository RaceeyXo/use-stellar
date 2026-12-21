"use client"

import { Check, Copy } from "@phosphor-icons/react"
import { useEffect, useState } from "react"

type Props = {
  text: string
  /** Visible text next to the icon, e.g. a shell command. Icon-only when omitted. */
  label?: React.ReactNode
  className?: string
}

/** Copies `text` to the clipboard and confirms with a check mark. */
export function CopyButton({ text, label, className = "" }: Props) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(t)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      // Clipboard can be blocked (insecure context, permissions). The text stays selectable.
    }
  }

  const icon = copied ? (
    <Check size={15} weight="bold" className="text-accent" />
  ) : (
    <Copy size={15} />
  )

  if (!label) {
    return (
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copied" : "Copy code"}
        className={`grid size-7 place-items-center rounded-md text-muted transition hover:bg-white hover:text-ink ${className}`}
      >
        {icon}
      </button>
    )
  }

  return (
    <div
      className={`inline-flex h-10 items-center gap-3 rounded-lg border border-line bg-white pr-1.5 pl-4 font-mono text-[13px] text-ink-soft ${className}`}
    >
      <span>{label}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copied" : `Copy ${text}`}
        className="grid size-7 place-items-center rounded-md text-muted transition hover:bg-wash hover:text-ink"
      >
        {icon}
      </button>
    </div>
  )
}

export function CopyCommand({ command }: { command: string }) {
  return (
    <CopyButton
      text={command}
      label={
        <>
          <span className="text-muted select-none">$ </span>
          {command}
        </>
      }
    />
  )
}
