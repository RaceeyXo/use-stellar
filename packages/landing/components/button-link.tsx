import Link from "next/link"
import type { ComponentProps } from "react"

type Variant = "primary" | "secondary"

const styles: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-strong",
  secondary: "border border-line bg-white text-ink hover:border-ink/25",
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return (
    <Link
      {...props}
      className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium whitespace-nowrap transition duration-200 ease-out-expo active:translate-y-px ${styles[variant]} ${className}`}
    />
  )
}
