import path from "node:path"
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The monorepo root holds the lockfile and the docs/ folder this site reads.
  turbopack: { root: path.join(__dirname, "../..") },
  async redirects() {
    return [
      { source: "/docs", destination: "/docs/getting-started/introduction", permanent: false },
    ]
  },
}

export default nextConfig
