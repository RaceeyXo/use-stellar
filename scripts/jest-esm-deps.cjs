/**
 * @stellar/stellar-sdk 17's CommonJS build `require()`s a few ESM-only
 * dependencies (#739). Node 22.12+ loads them natively, but Jest's module
 * runtime only does from Node 24.9, and CI also runs the suites on 22.12. So
 * Jest compiles exactly these packages to CommonJS with ts-jest; every other
 * node_modules file is still left untransformed.
 *
 * Used by the core, React Native and Vue Jest configs. Svelte runs on Vitest,
 * which loads ESM natively.
 */
const ESM_ONLY = [
  "@exodus/bytes",
  "@noble/ed25519",
  "@noble/hashes",
  "smol-toml",
  "uint8array-extras",
]

const escape = name => name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")
// Direct layout: node_modules/@noble/hashes/...
const direct = ESM_ONLY.map(escape).join("|")
// pnpm store layout: node_modules/.pnpm/@noble+hashes@2.4.0/node_modules/@noble/hashes/...
const store = ESM_ONLY.map(name => escape(name.replace("/", "+"))).join("|")

module.exports = {
  ESM_ONLY,
  transformIgnorePatterns: [
    `/node_modules/(?!\\.pnpm/)(?!(${direct})/)`,
    `/node_modules/\\.pnpm/(?!(${store})@)`,
  ],
  transform: {
    "/node_modules/.+\\.m?js$": [
      "ts-jest",
      {
        isolatedModules: true,
        tsconfig: { allowJs: true, module: "commonjs", target: "es2022", esModuleInterop: true },
      },
    ],
  },
}
