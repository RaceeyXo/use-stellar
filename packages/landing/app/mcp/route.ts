import { handleMcp } from "@/lib/mcp"

/**
 * The docs as an MCP server, over Streamable HTTP at /mcp:
 *   claude mcp add --transport http use-stellar https://www.use-stellar.xyz/mcp
 * Stateless and read-only. POST carries JSON-RPC; there is no server-to-client
 * stream, so GET and DELETE answer 405 as the transport spec allows.
 */

// Reads docs/ on each cold start; next.config.ts traces those files into this function.
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
}

export async function POST(req: Request) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400, headers: CORS }
    )
  }
  const reply = handleMcp(body)
  // Only notifications (or responses): accepted, nothing to say back.
  if (reply === null) return new Response(null, { status: 202, headers: CORS })
  return Response.json(reply, { headers: CORS })
}

export function GET() {
  return new Response(
    "use-stellar docs MCP server. Connect an MCP client to this URL over Streamable HTTP (POST). Setup: /docs/getting-started/ai",
    {
      status: 405,
      headers: { ...CORS, Allow: "POST, OPTIONS", "Content-Type": "text/plain; charset=utf-8" },
    }
  )
}

export function DELETE() {
  return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } })
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}
