import { fileURLToPath } from "node:url"
import { svelte } from "@sveltejs/vite-plugin-svelte"
import { defineConfig } from "vitest/config"

// Tests run against core's source, like the Vue adapter's, so a core change is
// tested here without rebuilding core first. The SDK dev dependency pins core's
// version, so pnpm links the same copy and a stubbed RPC is the one core calls.
const alias = {
  "use-stellar/core": fileURLToPath(new URL("../core/src/core.ts", import.meta.url)),
}

export default defineConfig({
  plugins: [svelte()],
  resolve: { alias },
  test: {
    restoreMocks: true,
    projects: [
      {
        extends: true,
        // Mounted components, effects and the DOM: Svelte's browser build.
        resolve: { conditions: ["browser"] },
        test: {
          name: "client",
          include: ["test/client/**/*.test.ts"],
          environment: "jsdom",
          setupFiles: ["test/client/setup.ts"],
        },
      },
      {
        extends: true,
        // svelte/server rendering, as SvelteKit does on each request.
        test: { name: "server", include: ["test/server/**/*.test.ts"], environment: "node" },
      },
    ],
  },
})
