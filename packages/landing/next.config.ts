import path from "node:path"
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The monorepo root holds the lockfile and the docs/ folder this site reads.
  turbopack: { root: path.join(__dirname, "../..") },
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // Static pages read docs/ at build time. The MCP server reads it at request
  // time, so its function has to ship with the markdown files.
  outputFileTracingIncludes: { "/mcp": ["../../docs/**/*.md"] },
  async rewrites() {
    return {
      // Every docs page also answers as markdown at its URL plus ".md", the
      // form llms.txt links to. Checked before pages, so the docs route
      // never sees "use-balance.md" as a page name.
      beforeFiles: [{ source: "/docs/:section/:page.md", destination: "/docs-md/:section/:page" }],
      afterFiles: [],
      fallback: [],
    }
  },
}

export default nextConfig
