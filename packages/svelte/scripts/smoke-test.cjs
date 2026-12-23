const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

const packageDir = path.resolve(__dirname, "..")
const corePackageDir = path.resolve(packageDir, "../core")
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "use-stellar-svelte-smoke-"))

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32" && !path.isAbsolute(command),
  })
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed\n${result.stdout}\n${result.stderr}`)
  }
}

function pack(dir) {
  const before = new Set(fs.readdirSync(tempDir))
  run("pnpm", ["pack", "--pack-destination", tempDir], dir)
  const tarball = fs.readdirSync(tempDir).find(file => file.endsWith(".tgz") && !before.has(file))
  assert.ok(tarball)
  return path.join(tempDir, tarball)
}

const coreTarball = pack(corePackageDir)
const svelteTarball = pack(packageDir)
const fixtureDir = path.join(tempDir, "fixture")
fs.mkdirSync(fixtureDir)
const svelteVersion = require("svelte/package.json").version
fs.writeFileSync(
  path.join(fixtureDir, "package.json"),
  JSON.stringify(
    {
      name: "use-stellar-svelte-smoke",
      private: true,
      type: "module",
      dependencies: {
        "@use-stellar/svelte": `file:${svelteTarball}`,
        "use-stellar": `file:${coreTarball}`,
        svelte: svelteVersion,
      },
    },
    null,
    2
  )
)
run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], fixtureDir)

// The tarball ships rune modules (`*.svelte.js`) for the app's Svelte
// toolchain to compile. Compile them here as a bundler would, for the server,
// then load the entry in plain Node.
const check = `
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { compileModule } from "svelte/compiler";

const require = createRequire(import.meta.url);
for (const dependency of ["react", "react-dom"]) {
  assert.throws(() => require.resolve(dependency), { code: "MODULE_NOT_FOUND" });
}

const dist = path.join("node_modules", "@use-stellar", "svelte", "dist");
const manifest = JSON.parse(fs.readFileSync(path.join(dist, "..", "package.json"), "utf8"));
assert.equal(manifest.exports["."].svelte, "./dist/index.js");
const shipped = fs.readdirSync(dist, { recursive: true }).map(String);
assert.ok(shipped.includes("index.d.ts"), "types ship with the package");
assert.ok(!shipped.some(file => /\\.test\\./.test(file)), "tests are not published");

let compiled = 0;
for (const file of shipped.filter(name => name.endsWith(".svelte.js"))) {
  const full = path.join(dist, file);
  const { js } = compileModule(fs.readFileSync(full, "utf8"), { filename: full, generate: "server" });
  fs.writeFileSync(full, js.code);
  compiled += 1;
}
assert.ok(compiled >= 5, "rune modules compile with the Svelte compiler");

const svelte = await import("@use-stellar/svelte");
for (const name of ["setStellarContext", "getStellarRuntime", "useWallet", "useSendPayment", "useSorobanContract", "useContractEvents"]) {
  assert.equal(typeof svelte[name], "function", name);
}
const runtime = svelte.createStellarRuntime({ network: "testnet" });
assert.equal(runtime.network, "testnet");
assert.equal(runtime.wallet.connected, false);
assert.equal(svelte.STELLAR_SVELTE_NETWORK, "testnet");
assert.equal(Object.keys(require.cache).some(file => /[\\\\/]react(?:-dom)?[\\\\/]/.test(file)), false);
`
fs.writeFileSync(path.join(fixtureDir, "check.mjs"), check)
run("node", ["check.mjs"], fixtureDir)
console.log("Svelte tarball compiled and loaded without React")
