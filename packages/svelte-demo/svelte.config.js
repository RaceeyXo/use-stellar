import adapter from "@sveltejs/adapter-static"
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte"

/**
 * A static, client-only build: a browser wallet has no server rendering story,
 * so `ssr = false` in `src/routes/+layout.ts` plus one prerendered shell
 * (`fallback`) is all this needs.
 *
 * @type {import("@sveltejs/kit").Config}
 */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({ fallback: "index.html" }),
    alias: {
      $lib: "src/lib",
    },
  },
}

export default config
