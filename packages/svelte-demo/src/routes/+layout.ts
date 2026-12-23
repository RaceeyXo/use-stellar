// A browser wallet only exists on the client, so this is a single-page app:
// nothing is server-rendered and nothing is prerendered. `adapter-static` writes
// `index.html` as the fallback shell (see `svelte.config.js`).
export const ssr = false
export const prerender = false
