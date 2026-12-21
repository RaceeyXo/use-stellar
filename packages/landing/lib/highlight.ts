import { createHighlighter, type BundledLanguage, type Highlighter } from "shiki"

// One highlighter for the landing page and every docs page, created once per
// build. It runs on the server only, so no highlighting code ships to the client.

export const CODE_THEME = "github-light"

export const CODE_LANGS: BundledLanguage[] = [
  "ts",
  "tsx",
  "typescript",
  "bash",
  "vue",
  "json",
  "markdown",
]

let highlighter: Promise<Highlighter> | undefined

export function getHighlighter() {
  highlighter ??= createHighlighter({ themes: [CODE_THEME], langs: CODE_LANGS })
  return highlighter
}

export async function highlightCode(code: string, lang: BundledLanguage = "tsx") {
  const h = await getHighlighter()
  return h.codeToHtml(code, { lang, theme: CODE_THEME })
}
