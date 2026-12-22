import Link from "next/link"

/** The use-stellar mark: a four-point star in a rounded square. */
export function LogoMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-ink" />
      <path
        d="M16 6.5c.7 5.2 4.3 8.8 9.5 9.5-5.2.7-8.8 4.3-9.5 9.5-.7-5.2-4.3-8.8-9.5-9.5 5.2-.7 8.8-4.3 9.5-9.5z"
        className="fill-white"
      />
    </svg>
  )
}

export function Logo() {
  return (
    <Link
      href="/"
      className="flex shrink-0 items-center gap-2 font-semibold tracking-tight whitespace-nowrap"
      aria-label="use-stellar home"
    >
      <LogoMark />
      use-stellar
    </Link>
  )
}
