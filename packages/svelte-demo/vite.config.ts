import adapter from "@sveltejs/adapter-static"
import { sveltekit } from "@sveltejs/kit/vite"
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte"
import { defineConfig } from "vite"

/**
 * A static, client-only build: a browser wallet has no server rendering story,
 * so `ssr = false` in `src/routes/+layout.ts` plus one prerendered shell
 * (`fallback`) is all this needs. SvelteKit 3 takes its config here, through
 * the `sveltekit()` plugin, instead of a `svelte.config.js` file, and `#lib`
 * (package.json `imports`) replaces `$lib`.
 */
export default defineConfig({
  plugins: [
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({ fallback: "index.html" }),
    }),
  ],
})
