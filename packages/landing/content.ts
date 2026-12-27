// Landing-page copy. Facts come from docs/ and packages/core: keep them in
// sync when hooks, wallets or bundle budgets change. Hook names and counts are
// read from docs/hooks at build time (see lib/docs.ts), not listed here.

export const hero = {
  chip: "hooks / react, vue, react-native",
  title: {
    lead: "The simplest way to build Stellar",
    /** Typed in turn on the second line. The first one is what crawlers and screen readers get. */
    words: ["dApps", "wallets", "payments", "trading apps", "Soroban apps"],
  },
  /** Underlined words must appear verbatim in `sub`. */
  sub: "Wallets, payments and Soroban contracts as typed React hooks. Stop rewriting Stellar glue code.",
  underline: ["Wallets", "payments", "Soroban"],
  install: "pnpm add use-stellar",
}

/** Every wallet with an adapter in packages/core/src/wallets. Copy that counts wallets reads this list. */
export const wallets = [
  "Freighter",
  "Albedo",
  "xBull",
  "Rabet",
  "HOT",
  "LOBSTR",
  "Trezor",
  "WalletConnect",
]

export type StackLayerIcon = "wallet" | "send" | "coins" | "contract" | "provider"

/** The hero's exploded stack, top layer first. Each layer lights up in turn. */
export const stackLayers: { hook: string; caption: string; icon: StackLayerIcon }[] = [
  { hook: "useWallet", caption: `${wallets.length} wallet adapters`, icon: "wallet" },
  { hook: "useSendPayment", caption: "build, sign and submit", icon: "send" },
  { hook: "useBalance", caption: "cached and deduplicated", icon: "coins" },
  { hook: "useSorobanContract", caption: "contract reads and writes", icon: "contract" },
  { hook: "StellarProvider", caption: "one provider, any network", icon: "provider" },
]

export const stats = [
  { value: String(wallets.length), label: "Wallet adapters behind one useWallet()" },
  { value: "18 kB", label: "Typical React app bundle, Stellar SDK excluded" },
  { value: "3", label: "Frameworks: React, Vue and React Native" },
]

export const problem = {
  title: "Every Stellar app rewrites the same glue code.",
  body: "Connection state, network endpoints, spinners, error classes, polling, and one account fetched three times by three components.",
  before: `const [balance, setBalance] = useState(null)
const [loading, setLoading] = useState(true)
const [error, setError] = useState(null)

useEffect(() => {
  const server = new Horizon.Server(HORIZON_URL)
  let cancelled = false
  server.loadAccount(address)
    .then((acc) => {
      if (cancelled) return
      const xlm = acc.balances.find(
        (b) => b.asset_type === "native")
      setBalance(xlm?.balance ?? "0")
    })
    .catch((e) => !cancelled && setError(e))
    .finally(() => !cancelled && setLoading(false))
  return () => { cancelled = true }
}, [address])`,
  after: `const { balance, loading, error } =
  useBalance({ watch: true })`,
  includes: ["cached", "deduplicated", "polling", "abort-safe", "typed errors"],
}

export type FeatureKey = "wallet" | "cache" | "payments" | "soroban" | "ssr" | "types"

export const features: {
  key: FeatureKey
  hook: string
  title: string
  body: string
  href: string
}[] = [
  {
    key: "wallet",
    hook: "useWallet",
    title: `One hook, ${wallets.length} wallets`,
    body: "Connect any supported wallet. Status, address, network and adapter errors come back typed.",
    href: "/docs/guides/wallets",
  },
  {
    key: "cache",
    hook: "Built-in cache",
    title: "Three hooks, one request",
    body: "Hooks reading the same address share one deduplicated Horizon call. Stale entries evict on their own.",
    href: "/docs/guides/caching",
  },
  {
    key: "payments",
    hook: "useSendPayment",
    title: "Payments without a state machine",
    body: "Build, sign and submit in one call. Loading, error and result states are handled for you.",
    href: "/docs/hooks/use-send-payment",
  },
  {
    key: "soroban",
    hook: "useSorobanContract",
    title: "Soroban, read and write",
    body: "Simulate read-only calls, invoke writes with useSorobanWrite and stream contract events into your UI.",
    href: "/docs/hooks/use-soroban-contract",
  },
  {
    key: "ssr",
    hook: "SSR-safe",
    title: "Ready for the App Router",
    body: "Wrap StellarProvider once in a client component. Horizon hooks are safe on the server.",
    href: "/docs/guides/ssr",
  },
  {
    key: "types",
    hook: "TypeScript",
    title: "Typed end to end",
    body: "Every hook ships its option and return types, plus StellarError codes you can switch on.",
    href: "/docs/guides/error-handling",
  },
]

export const featureSnippets: Record<"soroban" | "ssr" | "types", string> = {
  soroban: `const { data } = useSorobanContract({
  contractId: "CDLZ…3KQF",
  method: "balance",
})

const { invoke } = useSorobanWrite()`,
  ssr: `"use client"

export function Providers({ children }) {
  return <StellarProvider>{children}</StellarProvider>
}`,
  types: `if (error?.code === "WALLET_NOT_INSTALLED") {
  promptInstall()
}`,
}

export const walkthrough = [
  {
    file: "providers.tsx",
    title: "Wrap once",
    caption: "StellarProvider at the root",
    src: `"use client"

import { StellarProvider } from "use-stellar"

export function Providers({ children }) {
  return (
    <StellarProvider network="testnet">
      {children}
    </StellarProvider>
  )
}`,
  },
  {
    file: "wallet.tsx",
    title: "Connect and read",
    caption: "useWallet with useBalance",
    src: `import { useWallet, useBalance } from "use-stellar"

export function Wallet() {
  const { address, connected, connect } = useWallet()
  const { balance } = useBalance({ watch: true })

  if (!connected)
    return <button onClick={() => connect("freighter")}>Connect</button>

  return <p>{address}: {balance} XLM</p>
}`,
  },
  {
    file: "pay.tsx",
    title: "Send a payment",
    caption: "useSendPayment",
    src: `import { useSendPayment } from "use-stellar"

export function Pay({ to }: { to: string }) {
  const { send, loading } = useSendPayment()

  return (
    <button
      disabled={loading}
      onClick={() => send({ to, asset: "XLM", amount: "10" })}
    >
      {loading ? "Sending…" : "Send 10 XLM"}
    </button>
  )
}`,
  },
]

export const frameworks = [
  {
    name: "React",
    pkg: "use-stellar",
    logo: "/logos/react.svg",
    body: "The core hooks for React 18+, Next.js, Vite and Remix.",
    href: "/docs/getting-started/quickstart",
  },
  {
    name: "Vue",
    pkg: "@use-stellar/vue",
    logo: "/logos/vuedotjs.svg",
    body: "The same runtime as composables: useBalance, usePathPayment and more.",
    href: "/docs/guides/vue",
  },
  {
    name: "React Native",
    pkg: "@use-stellar/react-native",
    logo: "/logos/react.svg",
    body: "Mobile apps on the same API, with native-safe wallet handling.",
    href: "/docs/react-native/installation",
  },
]

/** Groups the hook pages on the landing page. Keys are docs/hooks file names. */
export const hookGroups: { name: string; slugs: string[] }[] = [
  {
    name: "Accounts",
    slugs: [
      "use-account",
      "use-account-exists",
      "use-balance",
      "use-create-account",
      "use-friend-bot",
      "use-account-merge",
      "use-manage-data",
      "use-set-options",
      "use-federation-lookup",
      "use-resolve-recipient",
    ],
  },
  {
    name: "Payments",
    slugs: [
      "use-send-payment",
      "use-submit-operations",
      "use-fee-bump",
      "use-path-payment",
      "use-payment-paths",
      "use-payments",
      "use-payment-history",
      "use-operations",
      "use-stream-payments",
    ],
  },
  {
    name: "Assets and DEX",
    slugs: [
      "use-asset",
      "use-add-trustline",
      "use-remove-trustline",
      "use-offers",
      "use-manage-offers",
      "use-orderbook",
      "use-trades",
      "use-trade-aggregations",
      "use-liquidity-pool",
      "use-claimable-balance",
      "use-create-claimable-balance",
      "use-claim-claimable-balance",
    ],
  },
  {
    name: "Soroban and network",
    slugs: [
      "use-soroban-contract",
      "use-soroban-write",
      "use-soroban-restore",
      "use-contract-data",
      "use-token",
      "use-contract-events",
      "use-network",
      "use-fee-stats",
      "use-transaction",
    ],
  },
  {
    name: "Wallets and anchors",
    slugs: [
      "use-wallet",
      "use-available-wallets",
      "use-sign-message",
      "use-sep10-auth",
      "use-sep12",
      "use-anchor",
      "use-sep38-quote",
      "use-transaction-history",
    ],
  },
]

export const faq = [
  {
    q: "Do I need to install @stellar/stellar-sdk separately?",
    a: "No. It ships as a regular dependency of use-stellar. Add it yourself only if your own code imports from it directly.",
  },
  {
    q: "Which wallets are supported?",
    a: "Freighter, Albedo, xBull, Rabet, HOT, Trezor and WalletConnect. Each wallet SDK is an optional peer dependency, so you install only the ones you use.",
  },
  {
    q: "Does it work with the Next.js App Router?",
    a: 'Yes. Add "use client" once, on a thin wrapper around StellarProvider. Every component inside it becomes a client subtree.',
  },
  {
    q: "Mainnet or testnet?",
    a: "StellarProvider defaults to testnet, which is what you want while building. Switch the network prop when you are ready to go live.",
  },
  {
    q: "How is this different from the raw SDK?",
    a: "The SDK gives you the primitives. use-stellar adds React state, caching, request deduplication, polling, wallet adapters and typed errors on top, the way wagmi does for Ethereum.",
  },
]
