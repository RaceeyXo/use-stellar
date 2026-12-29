#!/usr/bin/env node
/**
 * Extract ts/tsx fenced blocks from docs/ and compile them against the built
 * workspace packages. A block marked `tsx no-check` or `ts no-check` is skipped.
 * Errors print the Markdown file and the line of the opening fence.
 */
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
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

// The examples compile against the published type declarations.
if (!existsSync(join(root, "packages/core/dist/index.d.ts"))) {
  console.error("check-docs: the packages are not built. Run `pnpm build:lib` first.")
  process.exit(1)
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

// Modules the examples import that resolve from the workspace packages.
const pkg = path => join(root, "packages", path)
const modulePaths = {
  "use-stellar": ["packages/core/dist/index.d.ts"],
  "use-stellar/core": ["packages/core/dist/core.d.ts"],
  "@use-stellar/vue": ["packages/vue/dist/index.d.ts"],
  "@use-stellar/vue/test-utils": ["packages/vue/dist/test-utils.d.ts"],
  "@use-stellar/vue/nuxt": ["packages/vue/dist/nuxt/module.d.mts"],
  "@use-stellar/svelte": ["packages/svelte/dist/index.d.ts"],
  "@use-stellar/react-native": ["packages/react-native/dist/index.d.ts"],
  "@use-stellar/react-native/polyfills": ["packages/react-native/dist/polyfills.d.ts"],
  "@use-stellar/react-native/test-utils": ["packages/react-native/dist/test-utils.d.ts"],
  "@stellar/stellar-sdk": [relative(root, pkg("core/node_modules/@stellar/stellar-sdk"))],
  react: [relative(root, pkg("core/node_modules/@types/react"))],
  "react/*": [relative(root, pkg("core/node_modules/@types/react")) + "/*"],
  "react-dom/*": [relative(root, pkg("demo/node_modules/@types/react-dom")) + "/*"],
  next: [relative(root, pkg("demo/node_modules/next"))],
  vue: [relative(root, pkg("vue/node_modules/vue"))],
  // React Native 0.80+ publishes its types through the `exports` "types"
  // condition, which a `paths` entry for the package directory skips.
  "react-native": [
    relative(root, pkg("react-native/node_modules/react-native/types_generated/index.d.ts")),
  ],
  "@react-native-async-storage/async-storage": [
    relative(root, pkg("react-native/node_modules/@react-native-async-storage/async-storage")),
  ],
  "@testing-library/react": [relative(root, pkg("core/node_modules/@testing-library/react"))],
  "@testing-library/react-native": [
    relative(root, pkg("react-native/node_modules/@testing-library/react-native")),
  ],
  "@testing-library/react-native/*": [
    relative(root, pkg("react-native/node_modules/@testing-library/react-native")) + "/*",
  ],
}

// Packages an example may use that this repository does not install, and the
// app's own files (./App, *.vue). Their types are not what is being checked.
writeFileSync(
  join(outDir, "shims.d.ts"),
  [
    'declare module "*.vue" { const component: any; export default component }',
    'declare module "*.css" {}',
    ...["expo-uuid", "vitest", "better-sqlite3"].map(name => `declare module "${name}"`),
  ].join("\n") + "\n"
)

writeFileSync(
  join(outDir, "tsconfig.json"),
  JSON.stringify(
    {
      compilerOptions: {
        target: "ES2020",
        module: "esnext",
        moduleResolution: "bundler",
        // Each block is its own module, so two pages may both declare `App`.
        moduleDetection: "force",
        lib: ["ES2020", "DOM"],
        jsx: "react-jsx",
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        noEmit: true,
        typeRoots: [pkg("core/node_modules/@types")],
        types: ["jest", "node"],
        // No baseUrl (deprecated in TypeScript 6): absolute paths instead.
        paths: Object.fromEntries(
          Object.entries(modulePaths).map(([name, targets]) => [
            name,
            targets.map(target => join(root, target)),
          ])
        ),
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

// Run TypeScript's own entry point with the current Node binary instead of
// going through `npx`. Since Node 18.20 / 20.12 (CVE-2024-27980), spawning a
// `.cmd` file such as `npx.cmd` without `shell: true` fails with EINVAL on
// Windows; calling `node tsc` needs no shell and behaves the same everywhere.
const require = createRequire(import.meta.url)
const tsc = spawnSync(
  process.execPath,
  [
    require.resolve("typescript/bin/tsc"),
    "-p",
    join(outDir, "tsconfig.json"),
    "--pretty",
    "false",
    "--noEmit",
  ],
  { cwd: root, encoding: "utf8" }
)

if (tsc.error) {
  console.error(`check-docs: could not run tsc: ${tsc.error.message}`)
  process.exit(1)
}

const output = `${tsc.stdout ?? ""}${tsc.stderr ?? ""}`
// Examples are excerpts: they use names the surrounding text introduces
// (`address`, `wallet`) and import the reader's own files (`./App`). Those
// are not errors. A wrong import from a package, a wrong option name or a
// wrong field type still is.
const IGNORED = [
  /^TS2304: Cannot find name /,
  /^TS18004: No value exists in scope for the shorthand property /,
  /^TS2307: Cannot find module '\.{1,2}\//,
]

const byFile = new Map(units.map(unit => [unit.dest, unit]))
const problems = []
for (const line of output.split(/\r?\n/)) {
  const match = line.match(/^(.*)\((\d+),(\d+)\): error (.*)$/)
  if (!match) {
    // Continuation lines of a reported error are indented; anything else is
    // a compiler failure that must not pass silently.
    if (line.trim() && !/^\s/.test(line)) problems.push(line)
    continue
  }
  if (IGNORED.some(pattern => pattern.test(match[4]))) continue
  const unit =
    byFile.get(match[1]) ??
    [...byFile.values()].find(item => match[1].endsWith(item.dest.split("/").pop()))
  if (!unit) {
    problems.push(line)
    continue
  }
  const mdLine = unit.startLine + Math.max(0, Number(match[2]) - unit.bannerLines)
  problems.push(`${unit.rel}:${mdLine}: ${match[4]}`)
}

if (tsc.status !== 0 && problems.length === 0 && !output.includes("error TS")) {
  problems.push(output || "check-docs: tsc failed")
}
if (problems.length > 0) {
  for (const problem of problems) console.error(problem)
  console.error(
    `check-docs: ${problems.length} error(s). Fix the example, or mark a fragment that cannot compile with \`\`\`tsx no-check and say why in the PR.`
  )
  process.exit(1)
}
console.log(`check-docs: ${units.length} blocks compiled, ${skipped.length} marked no-check`)
