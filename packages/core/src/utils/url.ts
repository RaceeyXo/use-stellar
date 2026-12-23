/**
 * Removes trailing slashes from a server URL, so a path can be appended.
 *
 * A loop rather than `replace(/\/+$/, "")`: that regex backtracks on input
 * with many slashes (polynomial time), and these URLs come from a remote
 * `stellar.toml` or from the caller.
 */
export function stripTrailingSlashes(url: string): string {
  let end = url.length
  while (end > 0 && url.charCodeAt(end - 1) === 47 /* "/" */) end--
  return url.slice(0, end)
}
