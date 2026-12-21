import { ogImage, ogSize } from "@/lib/og"

export const alt = "use-stellar: the simplest way to build on Stellar"
export const size = ogSize
export const contentType = "image/png"

export default function Image() {
  return ogImage({
    kicker: "React hooks for the Stellar network",
    title: "The simplest way to build on Stellar",
  })
}
