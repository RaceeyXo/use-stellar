import { getAllDocs, getDoc, toLlmMarkdown } from "@/lib/docs"

// Served at /docs/<section>/<page>.md through a rewrite in next.config.ts.
export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return getAllDocs().map(({ section, name }) => ({ section, page: name }))
}

export async function GET(_req: Request, ctx: RouteContext<"/docs-md/[section]/[page]">) {
  const doc = getDoc(await ctx.params)
  if (!doc) return new Response("Not found", { status: 404 })
  return new Response(toLlmMarkdown(doc), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    },
  })
}
