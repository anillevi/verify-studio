/**
 * Only the Verify Studio page may change MCP permissions. The /api proxy (src/proxy.ts) also lets
 * token holders write, and the MCP bridge holds that token, so without this check an
 * agent could enable tenants for itself. Browsers always send Origin and
 * Sec-Fetch-Site on a fetch; the bridge sends neither.
 *
 * Limit: a local process can forge headers. It could also read the token and tenant
 * files, so that's outside what this boundary protects (an agent using MCP tools).
 */
export function mcpPolicyWriteRefusal(h: Headers): { status: 403; messageId: string; messageDescription: string } | null {
  const origin = h.get("origin");
  const site = h.get("sec-fetch-site");
  if (origin && site === "same-origin") return null;
  return {
    status: 403,
    messageId: "VS_MCP_POLICY_UI_ONLY",
    messageDescription: "MCP permissions can only be changed on Verify Studio's MCP page, not by an MCP client or script.",
  };
}
