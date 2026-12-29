import { getNav, type SectionId } from "@/lib/docs"
import { llmsSection, textHeaders } from "@/lib/llms"

// /llms/hooks.txt, /llms/vue.txt, ...: one docs section as plain text.
export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return getNav().map(s => ({ file: `${s.id}.txt` }))
}

export async function GET(_req: Request, ctx: RouteContext<"/llms/[file]">) {
  const { file } = await ctx.params
  const id = file.replace(/\.txt$/, "") as SectionId
  return new Response(llmsSection(id), { headers: textHeaders })
}
