# @use-stellar/typecheck-ts7

Private. Not published.

Runs TypeScript 7's native `tsc` over every project that `pnpm typecheck`
checks with plain `tsc`, so the code stays clean under TypeScript 7 while the
tools that load the compiler API (typescript-eslint, ts-jest, tsup's
declaration build, vue-tsc, @sveltejs/package) still need TypeScript 6. See
#751.

TypeScript 7 lives here, in its own package, so `tsc` means 7 only in this
directory: every other package keeps resolving its own TypeScript 6.

`pnpm typecheck` at the root runs it. When a package moves to TypeScript 7
itself, drop its project from the script; once every package has moved,
delete this package.

Not covered: `vue-demo` (vue-tsc), `@use-stellar/svelte` and `svelte-demo`
(svelte-check; `svelte-demo` is already on TypeScript 7).
