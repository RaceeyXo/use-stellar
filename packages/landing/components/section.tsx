type SectionProps = {
  id?: string
  label?: string
  className?: string
  children: React.ReactNode
}

/** A landing-page band: full width inside the page frame, separated by a hairline. */
export function Section({ id, label, className = "", children }: SectionProps) {
  return (
    <section
      id={id}
      aria-label={label}
      className={`border-t border-line px-5 py-20 md:px-12 md:py-28 ${className}`}
    >
      {children}
    </section>
  )
}

type HeadingProps = {
  eyebrow?: string
  title: React.ReactNode
  children?: React.ReactNode
  className?: string
}

/** Section title with optional eyebrow and lede, stacked. */
export function SectionHeading({ eyebrow, title, children, className = "" }: HeadingProps) {
  return (
    <div className={`reveal max-w-2xl ${className}`}>
      {eyebrow && <p className="mb-4 font-mono text-xs text-accent">{eyebrow}</p>}
      <h2 className="text-3xl leading-[1.08] font-semibold tracking-[-0.035em] text-balance md:text-[2.75rem]">
        {title}
      </h2>
      {children && (
        <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-ink-soft">{children}</p>
      )}
    </div>
  )
}
