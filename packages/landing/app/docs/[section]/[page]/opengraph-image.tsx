import { getAllDocs, getDoc, sectionTitle } from "@/lib/docs"
import { ogImage, ogSize } from "@/lib/og"

export const alt = "use-stellar documentation"
export const size = ogSize
export const contentType = "image/png"

export function generateStaticParams() {
  return getAllDocs().map(({ section, name }) => ({ section, page: name }))
}

export default async function Image({
  params,
}: {
  params: Promise<{ section: string; page: string }>
}) {
  const doc = getDoc(await params)
  return ogImage({
    kicker: doc ? `Docs / ${sectionTitle(doc.section)}` : "Docs",
    title: doc?.title ?? "use-stellar documentation",
  })
}
