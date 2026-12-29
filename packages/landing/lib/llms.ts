import { getAllDocs, getNav, markdownUrl, SECTIONS, toLlmMarkdown, type SectionId } from "./docs"
import { absoluteUrl, site } from "./site"

/**
 * Plain-text versions of the docs for language models, following
 * https://llmstxt.org: /llms.txt is an index of links, /llms-full.txt holds
 * every page, and /llms/<section>.txt holds one section.
 */

const SUMMARY =
  "React hooks for the Stellar network, with Vue, Svelte and React Native adapters: wallets, balances, payments, the DEX, anchors (SEPs) and Soroban contracts, as typed hooks over one shared query cache."

/** Facts an agent gets wrong without being told. Kept short: it heads every file. */
const ESSENTIALS = `Key facts for writing use-stellar code:

- Install: \`npm install use-stellar @stellar/stellar-sdk\`. Vue: \`@use-stellar/vue\`. Svelte: \`@use-stellar/svelte\`. React Native: \`@use-stellar/react-native\`.
- Wrap the app once in \`<StellarProvider network="testnet">\` (\`"testnet"\` or \`"mainnet"\`; the default is testnet). Every hook must render inside it. In Next.js App Router, put the provider in a \`"use client"\` wrapper component.
- Amounts and balances are decimal strings (\`"10.5"\`), never numbers: Stellar amounts have 7 decimal places and JavaScript numbers lose precision.
- Read hooks return their data (\`balance\`, \`account\`, ...) with \`loading\`, \`error\` and \`refetch\`. Write hooks return one async action named for the operation (\`send\`, \`addTrustline\`, \`pathPayment\`, \`submit\`, ...) plus \`loading\`, \`phase\`, \`error\`, \`result\` and \`reset\`. \`error\` is a \`StellarError | null\` with a stable \`code\`.
- Wallet hooks need a browser. Horizon-only reads also work on the server.
- Mainnet has no default Soroban RPC URL: set \`networkConfig.sorobanUrl\` for Soroban hooks on mainnet.`

function sectionPages(id: SectionId) {
  return getAllDocs().filter(d => d.section === id)
}

export function llmsIndex(): string {
  const lines = [`# ${site.name}`, "", `> ${SUMMARY}`, "", ESSENTIALS, ""]
  for (const section of getNav()) {
    lines.push(`## ${section.title}`, "")
    for (const doc of sectionPages(section.id)) {
      lines.push(
        `- [${doc.title}](${markdownUrl(doc)})${doc.description ? `: ${doc.description}` : ""}`
      )
    }
    lines.push("")
  }
  lines.push(
    "## Optional",
    "",
    `- [All docs in one file](${absoluteUrl("/llms-full.txt")}): every page above, about 1 MB. Prefer a section file below when you only need one part.`,
    ...getNav().map(
      s =>
        `- [${s.title}, full text](${absoluteUrl(`/llms/${s.id}.txt`)}): every ${s.title} page in one file.`
    ),
    `- [MCP server](${absoluteUrl("/mcp")}): search and read these docs as tools (Streamable HTTP). Setup: ${absoluteUrl("/docs/getting-started/ai.md")}`,
    `- [Changelog](${site.changelog})`,
    `- [Source on GitHub](${site.repo})`,
    ""
  )
  return lines.join("\n")
}

function bundle(title: string, docs: ReturnType<typeof getAllDocs>) {
  const head = [`# ${title}`, "", `> ${SUMMARY}`, "", ESSENTIALS, ""].join("\n")
  return [head, ...docs.map(toLlmMarkdown)].join("\n\n---\n\n")
}

export function llmsFull(): string {
  return bundle(`${site.name} documentation`, getAllDocs())
}

export function llmsSection(id: SectionId): string {
  const title = SECTIONS.find(s => s.id === id)?.title ?? id
  return bundle(`${site.name} documentation: ${title}`, sectionPages(id))
}

export const textHeaders = {
  "Content-Type": "text/plain; charset=utf-8",
  // Agents fetch these cross-origin from browsers and tools.
  "Access-Control-Allow-Origin": "*",
}
