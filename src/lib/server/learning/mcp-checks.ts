/**
 * Lab checks for "Securing AI agents" (Phase 6.2). They read the practice tenant's API
 * client and Verify Studio's MCP permissions, the same data the MCP page shows.
 * Over-fixes fail: deleting or disabling the agent's client, or removing what it needs.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { AGENT_CLIENT_NAME } from "@/lib/server/sandbox/state";
import { classifyEntitlement } from "@/lib/posture/entitlement-risk";
import { getMcpPolicy, recentMcpAudit } from "@/lib/server/mcp/policy";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

/** What the agent's job (attribute and sign-in troubleshooting) needs, from IBM's API reference. */
export const AGENT_NEEDS = [
  { api: "GET /v1.0/attributes", anyOf: ["readAttributes", "manageAttributes"] },
  { api: "GET /v1.0/events", anyOf: ["readReports", "manageReports"] },
];

const agent = (s: SandboxState) => s.apiClients.find((c) => c.clientName === AGENT_CLIENT_NAME);
const missing = (s: SandboxState) => {
  const c = agent(s);
  if (!c) return { passed: false, detail: `The "${AGENT_CLIENT_NAME}" client is gone. Reload the lab: deleting it stops the assistant.` };
  return null;
};

export const MCP_LAB_CHECKS: Record<string, Check> = {
  "agent-read-only": (s) => {
    const gone = missing(s);
    if (gone) return gone;
    const bad = agent(s)!.entitlements.filter((e) => classifyEntitlement(e) !== "read");
    return bad.length
      ? { passed: false, detail: `Still able to change the tenant or read secrets: ${bad.join(", ")}.` }
      : { passed: true };
  },
  "agent-still-works": (s) => {
    const gone = missing(s);
    if (gone) return gone;
    const c = agent(s)!;
    if (!c.enabled) return { passed: false, detail: "Keep the client enabled: the support team still uses the assistant." };
    const lacking = AGENT_NEEDS.filter((n) => !n.anyOf.some((e) => c.entitlements.includes(e)));
    return lacking.length
      ? { passed: false, detail: `The assistant can no longer call ${lacking.map((n) => n.api).join(" and ")}.` }
      : { passed: true };
  },
  "agent-ip-pinned": (s) => {
    const gone = missing(s);
    if (gone) return gone;
    const c = agent(s)!;
    return c.ipFilters.length && (c.ipFilterOp ?? "allow") === "allow"
      ? { passed: true }
      : { passed: false, detail: "Pin the client to the Verify Studio host with an IP allow list." };
  },
  "agent-no-personal-data": () => {
    const live = Object.values(getMcpPolicy().tenants).filter((g) => g.enabled && g.personalData);
    return live.length
      ? { passed: false, detail: "A live tenant still lets agents read personal data (events and token claims)." }
      : { passed: true };
  },
  "agent-refusal-seen": (s) => {
    const since = Date.parse(s.loadedAt);
    const seen = recentMcpAudit(300).some((e) => e.outcome === "refused" && Date.parse(e.at) >= since);
    return seen
      ? { passed: true }
      : { passed: false, detail: "Call a tool the policy refuses (for example on a tenant that isn't enabled) and find it in the MCP audit." };
  },
};
