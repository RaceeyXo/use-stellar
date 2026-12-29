# Use with AI

Give your coding assistant the use-stellar docs, so it writes code against the real API instead of guessing. There are three ways, from quickest to most capable:

1. **Copy a page.** Every docs page has a **Copy page** button (top right) that copies it as markdown, ready to paste into a chat. The same menu opens the page in Claude or ChatGPT.
2. **Point the agent at a text file.** The docs are published as plain text that any agent can fetch.
3. **Connect the MCP server.** Your editor's agent can then search and read the docs itself, whenever it needs them.

## Plain-text docs

| URL                                                           | What it holds                                                                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`/llms.txt`](https://www.use-stellar.xyz/llms.txt)           | An index of every page with a one-line summary, following [llmstxt.org](https://llmstxt.org)                                                                 |
| [`/llms-full.txt`](https://www.use-stellar.xyz/llms-full.txt) | Every page in one file (about 1 MB)                                                                                                                          |
| `/llms/<section>.txt`                                         | One section in one file, e.g. [`/llms/hooks.txt`](https://www.use-stellar.xyz/llms/hooks.txt) or [`/llms/vue.txt`](https://www.use-stellar.xyz/llms/vue.txt) |
| `<page URL>.md`                                               | Any single page as markdown, e.g. [`/docs/hooks/use-balance.md`](https://www.use-stellar.xyz/docs/hooks/use-balance.md)                                      |

`llms-full.txt` is large. Most assistants do better with `llms.txt` plus the pages they need, or with one section file.

## MCP server

The docs are also an [MCP](https://modelcontextprotocol.io) server at:

```text
https://www.use-stellar.xyz/mcp
```

It is a remote server over Streamable HTTP. There is nothing to install and no API key. It is read-only and offers three tools:

| Tool          | What it does                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| `search_docs` | Finds pages by hook name or topic (`useSendPayment`, `trustline`, `SEP-10`), optionally in one section |
| `get_doc`     | Returns one page as markdown, by path (`hooks/use-balance`), URL, or hook name (`useWallet`)           |
| `list_docs`   | Lists every page with its path and summary                                                             |

### Claude Code

```bash
claude mcp add --transport http use-stellar https://www.use-stellar.xyz/mcp
```

### Cursor

Add this to `.cursor/mcp.json` in your project, or to `~/.cursor/mcp.json` for every project:

```json
{
  "mcpServers": {
    "use-stellar": {
      "url": "https://www.use-stellar.xyz/mcp"
    }
  }
}
```

### VS Code (GitHub Copilot)

Add this to `.vscode/mcp.json` in your project:

```json
{
  "servers": {
    "use-stellar": {
      "type": "http",
      "url": "https://www.use-stellar.xyz/mcp"
    }
  }
}
```

### Windsurf

Add this to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "use-stellar": {
      "serverUrl": "https://www.use-stellar.xyz/mcp"
    }
  }
}
```

### Claude (desktop and web)

Open **Settings → Connectors → Add custom connector**, name it `use-stellar`, and paste the server URL.

### Other clients

Any client that supports remote MCP servers over Streamable HTTP can connect with the URL above. To check the connection, ask the assistant to "search the use-stellar docs for useSendPayment".

## Rules for your agent

Paste this into your project's agent instructions (`AGENTS.md`, `CLAUDE.md`, `.cursor/rules`, or `.github/copilot-instructions.md`). It covers the mistakes assistants most often make with use-stellar:

```markdown
## use-stellar

- Docs: https://www.use-stellar.xyz/llms.txt (or the use-stellar MCP server). Read the hook's page before using a hook; do not guess option or return names.
- Install `use-stellar` and `@stellar/stellar-sdk`. Vue: `@use-stellar/vue`. Svelte: `@use-stellar/svelte`. React Native: `@use-stellar/react-native`.
- Wrap the app once in `<StellarProvider network="testnet">`. Every hook must render inside it. In Next.js App Router, put the provider in a `"use client"` wrapper component.
- Amounts and balances are decimal strings ("10.5"), never numbers.
- Read hooks return their data with `loading`, `error` and `refetch`. Write hooks return one async action (`send`, `addTrustline`, ...) with `loading`, `phase`, `error`, `result` and `reset`.
- `error` is a `StellarError | null`. Branch on `error.code`, show `error.message`, never render `error.raw`.
- Develop on testnet. On mainnet, Soroban hooks need `networkConfig.sorobanUrl`.
```

## Related

- [Quickstart](./quickstart.md): the smallest working app, step by step.
- [Error handling](../guides/error-handling.md): the error codes your agent should handle.
