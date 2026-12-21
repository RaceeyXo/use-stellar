import { readdirSync, readFileSync } from "fs"
import { join } from "path"
import type {
  UseFriendbotReturn,
  UseLiquidityPoolOptions,
  UseLiquidityPoolReturn,
  UseLiquidityPoolActionsReturn,
  LiquidityPoolDepositOptions,
  LiquidityPoolWithdrawOptions,
} from "../index"

// #553: useFriendbot and the liquidity pool hooks were written but never
// exported. This lists every hook file and fails when one is missing from an
// entry point, so it cannot happen again.

const HOOKS_DIR = join(__dirname, "..", "hooks")

/** `export function useX` names declared by each non-test hook file. */
function declaredHooks(): string[] {
  return readdirSync(HOOKS_DIR)
    .filter(file => /^use\w+\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .flatMap(file =>
      [...readFileSync(join(HOOKS_DIR, file), "utf8").matchAll(/export function (use\w+)/g)].map(
        match => match[1]!
      )
    )
}

describe("every hook is exported (#553)", () => {
  const hooks = declaredHooks()

  it("finds the hook files", () => {
    expect(hooks).toEqual(
      expect.arrayContaining(["useFriendbot", "useLiquidityPool", "useLiquidityPoolActions"])
    )
  })

  it.each([
    ["use-stellar", "../index"],
    ["React Native", "../index.react-native"],
  ])("%s entry exports each hook", (_name, entry) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loads each entry by path
    const exported = require(entry) as Record<string, unknown>
    const missing = hooks.filter(name => typeof exported[name] !== "function")
    expect(missing).toEqual([])
  })

  it("exports their option and return types", () => {
    // Compiles only if the types are exported from the root entry.
    const types: [
      UseFriendbotReturn | null,
      UseLiquidityPoolOptions | null,
      UseLiquidityPoolReturn | null,
      UseLiquidityPoolActionsReturn | null,
      LiquidityPoolDepositOptions | null,
      LiquidityPoolWithdrawOptions | null,
    ] = [null, null, null, null, null, null]
    expect(types).toHaveLength(6)
  })
})
