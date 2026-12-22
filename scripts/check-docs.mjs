#!/usr/bin/env node
/**
 * Extract ts/tsx fenced blocks from docs/ and compile them against the built
 * workspace packages. A block marked `tsx no-check` or `ts no-check` is skipped.
 * Errors print the Markdown file and the line of the opening fence.
 */
import { spawnSync } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const docsDir = join(root, "docs")
const outDir = join(root, ".docs-check")
const FENCE = /^```(tsx|ts)(\s+no-check)?\s*$/

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, acc)
    else if (entry.name.endsWith(".md")) acc.push(path)
  }
  return acc
}

function extractBlocks(file) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/)
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const match = lines[i].match(FENCE)
    if (!match) {
      i += 1
      continue
    }
    const lang = match[1]
    const skip = Boolean(match[2])
    const startLine = i + 1
    i += 1
    const body = []
    while (i < lines.length && !lines[i].startsWith("```")) {
      body.push(lines[i])
      i += 1
    }
    blocks.push({ lang, skip, startLine, code: body.join("\n") })
    i += 1
  }
  return blocks
}

function looksLikeFragment(code) {
  const trimmed = code.trim()
  if (!trimmed) return true
  if (trimmed.includes("<template") || trimmed.startsWith("<")) return true
  if (!/\b(import|export|function|const|let|class|interface|type)\b/.test(trimmed)) return true
  return false
}

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

const files = walk(docsDir)
const units = []
const skipped = []

for (const file of files) {
  const rel = relative(root, file)
  for (const [index, block] of extractBlocks(file).entries()) {
    if (block.skip) {
      skipped.push(`${rel}:${block.startLine}`)
      continue
    }
    if (looksLikeFragment(block.code) && !block.code.includes("import ")) {
      continue
    }
    const ext = block.lang === "tsx" || /<[A-Za-z]/.test(block.code) ? "tsx" : "ts"
    const name = `${rel.replace(/[\\/]/g, "__")}__${index}.${ext}`
    const dest = join(outDir, name)
    const banner = `// source: ${rel}:${block.startLine}\n`
    writeFileSync(dest, banner + block.code + (block.code.endsWith("\n") ? "" : "\n"))
    units.push({ dest, rel, startLine: block.startLine, bannerLines: 1 })
  }
}

writeFileSync(
  join(outDir, "tsconfig.json"),
  JSON.stringify(
    {
      compilerOptions: {
        target: "ES2020",
        module: "esnext",
        moduleResolution: "bundler",
        lib: ["ES2020", "DOM"],
        jsx: "react-jsx",
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        noEmit: true,
        baseUrl: root,
        paths: {
          "use-stellar": ["packages/core/dist/index.d.ts"],
          "use-stellar/core": ["packages/core/dist/core.d.ts"],
          "@use-stellar/vue": ["packages/vue/dist/index.d.ts"],
          "@use-stellar/svelte": ["packages/svelte/dist/index.d.ts"],
          "@use-stellar/react-native": ["packages/react-native/dist/index.d.ts"],
        },
      },
      include: ["./**/*.ts", "./**/*.tsx"],
    },
    null,
    2
  )
)

if (units.length === 0) {
  console.log("check-docs: no compilable ts/tsx blocks found")
  process.exit(0)
}

const tsc = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["tsc", "-p", join(outDir, "tsconfig.json"), "--pretty", "false", "--noEmit"],
  { cwd: root, encoding: "utf8" }
)

const output = `${tsc.stdout ?? ""}${tsc.stderr ?? ""}`
if (tsc.status === 0) {
  console.log(`check-docs: ${units.length} blocks compiled, ${skipped.length} marked no-check`)
  process.exit(0)
}

const byFile = new Map(units.map(unit => [unit.dest, unit]))
let reported = 0
for (const line of output.split(/\r?\n/)) {
  const match = line.match(/^(.*)\((\d+),(\d+)\): error (.*)$/)
  if (!match) {
    if (line.trim()) console.error(line)
    continue
  }
  const unit = byFile.get(match[1]) ?? [...byFile.values()].find(item => match[1].endsWith(item.dest.split("/").pop()))
  if (!unit) {
    console.error(line)
    continue
  }
  const mdLine = unit.startLine + Math.max(0, Number(match[2]) - unit.bannerLines)
  console.error(`${unit.rel}:${mdLine}: ${match[4]}`)
  reported += 1
}

if (reported === 0) {
  console.error(output || "check-docs: tsc failed")
}
process.exit(1)
