/**
 * #699 asks every new write composable to surface a wrong network, an offline
 * device and a rejected signature, and to ignore a result that arrives after
 * the component is gone. One table runs those cases for all six, so a seventh
 * is one row.
 */
import { StellarError } from "use-stellar/core"
import { createStellarTestHarness } from "../test-utils"
import { useAccountMerge } from "../useAccountMerge"
import { useClaimClaimableBalance } from "../useClaimClaimableBalance"
import { useCreateClaimableBalance } from "../useCreateClaimableBalance"
import { useFeeBump } from "../useFeeBump"
import { useManageData } from "../useManageData"
import { useSetOptions } from "../useSetOptions"

jest.mock("use-stellar/core", () => ({
  ...jest.requireActual("use-stellar/core"),
  setOptions: jest.fn(),
  manageData: jest.fn(),
  feeBump: jest.fn(),
  createClaimableBalance: jest.fn(),
  claimClaimableBalance: jest.fn(),
  accountMerge: jest.fn(),
  onlineManager: { isOnline: jest.fn(() => true) },
  isBrowser: jest.fn(() => true),
}))

import {
  accountMerge,
  claimClaimableBalance,
  createClaimableBalance,
  feeBump,
  manageData,
  onlineManager,
  setOptions,
} from "use-stellar/core"

const ACCOUNT = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

interface WriteState {
  loading: { value: boolean }
  error: { value: StellarError | null }
  result: { value: unknown }
}

interface Row {
  name: string
  action: jest.Mock
  use: () => WriteState
  call: (state: never) => Promise<unknown>
  /** How a failed call ends, matching the React hook: it rejects, or it resolves to `null`. */
  failure?: "rejects" | "null"
}

const rows: Row[] = [
  {
    name: "useSetOptions",
    failure: "null",
    action: setOptions as jest.Mock,
    use: useSetOptions,
    call: (s: ReturnType<typeof useSetOptions>) => s.setOptions({ homeDomain: "example.org" }),
  },
  {
    name: "useManageData",
    action: manageData as jest.Mock,
    use: useManageData,
    call: (s: ReturnType<typeof useManageData>) => s.setData("greeting", "hello"),
  },
  {
    name: "useFeeBump",
    action: feeBump as jest.Mock,
    use: useFeeBump,
    call: (s: ReturnType<typeof useFeeBump>) =>
      s.feeBump({ innerXdr: "signed-envelope", fee: "200" }),
  },
  {
    name: "useCreateClaimableBalance",
    action: createClaimableBalance as jest.Mock,
    use: useCreateClaimableBalance,
    call: (s: ReturnType<typeof useCreateClaimableBalance>) =>
      s.createClaimableBalance({
        asset: "XLM",
        amount: "1",
        claimants: [{ destination: ACCOUNT }],
      } as Parameters<ReturnType<typeof useCreateClaimableBalance>["createClaimableBalance"]>[0]),
  },
  {
    name: "useClaimClaimableBalance",
    failure: "null",
    action: claimClaimableBalance as jest.Mock,
    use: useClaimClaimableBalance,
    call: (s: ReturnType<typeof useClaimClaimableBalance>) =>
      s.claim({ balanceId: "a".repeat(72) }),
  },
  {
    name: "useAccountMerge",
    action: accountMerge as jest.Mock,
    use: useAccountMerge,
    call: (s: ReturnType<typeof useAccountMerge>) => s.merge({ destination: ACCOUNT }),
  },
]

const mockOnline = onlineManager.isOnline as jest.Mock

beforeEach(() => {
  jest.clearAllMocks()
  mockOnline.mockReturnValue(true)
})

/** Settles a call the way its React hook does on failure, and checks it. */
async function expectFailure(row: Row, pending: Promise<unknown>, code: string) {
  if (row.failure === "null") await expect(pending).resolves.toBeNull()
  else await expect(pending).rejects.toMatchObject({ code })
}

describe.each(rows)("$name", row => {
  const { action, use, call } = row

  it.each(["WRONG_NETWORK", "WALLET_REQUEST_REJECTED"] as const)(
    "surfaces %s from the action on `error`",
    async code => {
      action.mockRejectedValue(new StellarError(code, `failed with ${code}`))
      const harness = createStellarTestHarness({ network: "testnet" })
      const state = harness.run(use)

      await expectFailure(row, call(state as never), code)
      expect(state.error.value?.code).toBe(code)
      expect(state.loading.value).toBe(false)
      harness.dispose()
    }
  )

  it("reports offline as NETWORK_ERROR on `error` without calling the action", async () => {
    mockOnline.mockReturnValue(false)
    const harness = createStellarTestHarness({ network: "testnet" })
    const state = harness.run(use)

    await expectFailure(row, call(state as never), "NETWORK_ERROR")
    expect(state.error.value?.code).toBe("NETWORK_ERROR")
    expect(action).not.toHaveBeenCalled()
    harness.dispose()
  })

  it("ignores a result that arrives after the scope is disposed", async () => {
    let settle!: (value: unknown) => void
    action.mockReturnValue(new Promise(resolve => (settle = resolve)))
    const harness = createStellarTestHarness({ network: "testnet" })
    const state = harness.run(use)

    const pending = call(state as never)
    expect(state.loading.value).toBe(true)
    harness.dispose()
    settle({ hash: "late", status: "success", closedAccount: ACCOUNT })
    await pending

    expect(state.result.value).toBeNull()
    expect(state.error.value).toBeNull()
  })
})
