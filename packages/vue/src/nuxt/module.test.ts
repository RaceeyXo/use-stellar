jest.mock("@nuxt/kit", () => ({
  addImports: jest.fn(),
  addPlugin: jest.fn(),
  createResolver: jest.fn(() => ({ resolve: (path: string) => `resolved:${path}` })),
  defineNuxtModule: jest.fn(definition => definition),
}))

import { addImports, addPlugin } from "@nuxt/kit"
import { composableNames, createModuleDefinition } from "./module-definition"

const mockAddPlugin = addPlugin as jest.Mock
const mockAddImports = addImports as jest.Mock

beforeEach(() => {
  mockAddPlugin.mockClear()
  mockAddImports.mockClear()
})

const fakeExports = {
  useBalance: () => null,
  useSendPayment: () => null,
  createStellarPlugin: () => null,
  NETWORK_CONFIGS: {},
  user: "not a composable",
}

test("registers the packaged runtime plugin", async () => {
  const moduleDefinition = createModuleDefinition(
    "file:///package/dist/nuxt/module.mjs",
    async () => ({})
  )
  expect(moduleDefinition.meta).toEqual(
    expect.objectContaining({ name: "@use-stellar/vue", configKey: "stellar" })
  )
  expect(moduleDefinition.defaults).toEqual({ autoImports: true })
  await moduleDefinition.setup()
  expect(mockAddPlugin).toHaveBeenCalledWith({ src: "resolved:./runtime/plugin" })
})

test("auto-imports every exported use* composable from the package (#499)", async () => {
  const moduleDefinition = createModuleDefinition("file:///m.mjs", async () => fakeExports)
  await moduleDefinition.setup(moduleDefinition.defaults)
  expect(mockAddImports).toHaveBeenCalledWith([
    { name: "useBalance", from: "@use-stellar/vue" },
    { name: "useSendPayment", from: "@use-stellar/vue" },
  ])
})

test("autoImports: false keeps imports explicit (#499)", async () => {
  const loadExports = jest.fn(async () => fakeExports)
  const moduleDefinition = createModuleDefinition("file:///m.mjs", loadExports)
  await moduleDefinition.setup({ autoImports: false })
  expect(mockAddImports).not.toHaveBeenCalled()
  expect(loadExports).not.toHaveBeenCalled()
  expect(mockAddPlugin).toHaveBeenCalled()
})

test("in a Nuxt fixture app, useBalance resolves without an import (#499)", async () => {
  // The real package entry, as a Nuxt app would load it: the module registers each
  // composable, and the auto-import registry hands `useBalance` the package's own function.
  const packageExports = jest.requireActual("../index") as Record<string, unknown>
  const moduleDefinition = createModuleDefinition("file:///m.mjs", async () => packageExports)
  await moduleDefinition.setup(moduleDefinition.defaults)

  const registry = new Map<string, unknown>(
    (mockAddImports.mock.calls[0][0] as { name: string; from: string }[]).map(entry => [
      entry.name,
      entry.from === "@use-stellar/vue" ? packageExports[entry.name] : undefined,
    ])
  )
  expect(registry.get("useBalance")).toBe(packageExports.useBalance)
  // Every exported composable is registered, and nothing else.
  expect([...registry.keys()]).toEqual(composableNames(packageExports))
  expect(registry.has("useSorobanWrite")).toBe(true)
  expect(registry.has("createStellarPlugin")).toBe(false)
})

// The runtime plugin's behaviour (configuration, SSR, autoConnect) is covered
// in module.autoconnect.test.ts, against the shared installer it delegates to.
