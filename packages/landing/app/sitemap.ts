import type { MetadataRoute } from "next"
import { getAllDocs } from "@/lib/docs"
import { absoluteUrl } from "@/lib/site"

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl("/"), changeFrequency: "weekly", priority: 1 },
    ...getAllDocs().map((doc) => ({
      url: absoluteUrl(doc.href),
      lastModified: doc.lastModified,
      changeFrequency: "monthly" as const,
      priority: doc.section === "getting-started" ? 0.9 : 0.7,
    })),
  ]
}
