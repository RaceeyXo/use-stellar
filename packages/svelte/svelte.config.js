// Read by svelte-package (the build), svelte-check (the typecheck) and the
// vitest Svelte plugin. `.svelte.ts` modules hold runes, so they ship as
// `.svelte.js` and are compiled by the consuming app's Svelte toolchain.
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte"

export default {
  preprocess: vitePreprocess(),
}
