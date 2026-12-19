/**
 * L3 live labs, API clients (docs/LIVE-LEARNING-PLAN.md §2 Group C).
 *
 * Start plants a mis-scoped `vs-learn-` API client through the documented
 * POST /v1.0/apiclients. Every planted client is created **disabled**, so an
 * over-privileged lab client can never be used to call the tenant; its secret
 * is discarded at once (never stored or shown). Checks read only that client
 * back (GET /v1.0/apiclients/{clientId}) and grade it with the same rules as
 * practice, including the real Posture Auditor rules for the NHI lab.
 *
 * Practice requires the client to stay enabled. On live, the checks grade the
 * entitlements the job needs instead: switching a planted client on would only
 * create a usable credential nobody owns.
 */
import type { LiveCheckContext, LiveItem, LiveSeedContext } from "@/lib/server/learning/live-engine";
import { toPostureApiClient } from "@/lib/server/posture-collect";
import { runPosture } from "@/lib/posture/engine";
import type { PostureApiClient } from "@/lib/posture/types";
import { classifyEntitlement } from "@/lib/posture/entitlement-risk";
import { clientCanCall, describeEntitlement } from "@/lib/verify-api/entitlements";
import { VERIFY_API } from "@/lib/verify-api/manifest";
import { AGENT_NEEDS } from "@/lib/server/learning/mcp-checks";
import { recentMcpAudit, getMcpPolicy } from "@/lib/server/mcp/policy";

type Json = Record<string, unknown>;
type Result = { passed: boolean; detail?: string };
const pass = (detail?: string): Result => ({ passed: true, ...(detail ? { detail } : {}) });
const fail = (detail: string): Result => ({ passed: false, detail });

const CLIENT_ENDPOINTS = ["apiClientCreate", "apiClientGet", "apiClientUpdate", "apiClientDelete"] as const;

/** Entitlement sets copied from the practice scenarios (all in IBM's createapiclient list). */
const CI_ENTITLEMENTS = ["manageAPIClients", "manageUsers", "manageAppAccessAdmin", "readAppConfigAndClientSecret", "manageGroups", "manageIdentitySources", "readReports"];
const AGENT_ENTITLEMENTS = ["manageUsers", "manageAttributes", "manageAppAccessAdmin", "readAppConfigAndClientSecret", "readReports"];

async function plantClient(ctx: LiveSeedContext, role: string, body: { description: string; entitlements: string[]; ipFilters?: string[] }) {
  const name = ctx.name(role);
  const res = await ctx.send<Json>("POST", VERIFY_API.apiClientCreate.path, {
    clientName: name,
    enabled: false,
    description: `${body.description} Verify Studio live lab (disabled); safe to delete.`,
    entitlements: body.entitlements,
    ipFilterOp: body.ipFilters?.length ? "allow" : null,
    ...(body.ipFilters?.length ? { ipFilters: body.ipFilters } : {}),
  });
  // Documented: the response or the Location header carries the new id. The secret is ignored.
  const id = String((res.data as Json | undefined)?.id ?? "") || (res.location ?? "").split("/").filter(Boolean).pop() || "";
  if (!id) throw new Error("The tenant created the API client but didn't return its id.");
  ctx.track({ kind: "apiClient", id, name, role });
}

async function planted(ctx: LiveCheckContext, role: string): Promise<{ c?: PostureApiClient; gone?: Result }> {
  const r = ctx.session.seeded.find((x) => x.role === role);
  if (!r) return { gone: fail("Start the lab first.") };
  try {
    const raw = await ctx.get<Json>(VERIFY_API.apiClientGet.path.replace("{clientId}", encodeURIComponent(r.id)));
    return { c: toPostureApiClient({ ...raw, id: r.id }, 0) };
  } catch (e) {
    if ((e as { status?: number }).status === 404) return { gone: fail(`'${r.name}' is gone. Restart the lab: deleting the client stops whatever uses it.`) };
    throw e;
  }
}

const onClient =
  (role: string, fn: (c: PostureApiClient) => Result) =>
  async (ctx: LiveCheckContext): Promise<Result> => {
    const { c, gone } = await planted(ctx, role);
    return c ? fn(c) : gone!;
  };

/** The real Posture Auditor rules, run on just this client. */
function ruleIds(c: PostureApiClient): string[] {
  const r = runPosture({
    tenantLabel: "Live lab",
    tenantUrl: "https://example.verify.ibm.com",
    isDemo: false,
    apps: [],
    appsAccessible: false,
    apiClients: [{ ...c, enabled: true }],
    apiClientsAccessible: true,
    policies: { accessible: false, total: 0, custom: 0 },
    events: { accessible: false, total: 0, failures: 0 },
  });
  return r.findings.filter((f) => f.resourceId === c.id).map((f) => f.ruleId);
}

const pinned = (c: PostureApiClient) => c.ipFilters.length > 0 && (c.ipFilterOp ?? "allow") === "allow";

export const L3_CLIENT_ITEMS: Record<string, LiveItem> = {
  "lab-missing-entitlement": {
    endpoints: [...CLIENT_ENDPOINTS],
    creates: ["One disabled API client (vs-learn-…-bot) holding only readUsers"],
    ticket:
      "INC-1187 · The helpdesk unlock bot (planted on your tenant as vs-learn-missing-entitlement-…-bot, disabled) can look users up but every unlock fails with 403. Fix its permissions without over-granting.",
    steps: [
      { text: "Open the hub's API clients panel and use 'Why 403?' with the vs-learn bot and the 'Look up and unlock users' task.", href: "/" },
      { text: "Note which call fails and which entitlements would allow it." },
      { text: "Edit the bot's entitlements: add the narrowest one that works, and don't remove what it already uses." },
      { text: "Run the check." },
    ],
    seed: (ctx) => plantClient(ctx, "bot", { description: "Helpdesk unlock bot.", entitlements: ["readUsers"], ipFilters: ["198.51.100.20/32"] }),
    liveChecks: {
      "bot-can-patch-users": onClient("bot", (c) =>
        clientCanCall(VERIFY_API.scimUserPatch, c.entitlements) ? pass() : fail(`The bot holds: ${c.entitlements.join(", ") || "(none)"}. None of them allows PATCH /v2.0/Users/{id}.`)
      ),
      "bot-can-read-users": onClient("bot", (c) => (clientCanCall(VERIFY_API.scimUsers, c.entitlements) ? pass() : fail("It can no longer look users up."))),
      "bot-no-high-risk": onClient("bot", (c) => {
        const risky = c.entitlements.filter((e) => describeEntitlement(e).highRisk);
        return risky.length ? fail(`High-risk entitlement(s) added: ${risky.join(", ")}. A narrower one also fixes the 403.`) : pass();
      }),
    },
  },

  "lab-nhi-ci-client": {
    endpoints: [...CLIENT_ENDPOINTS],
    creates: ["One disabled API client (vs-learn-…-ci) with takeover and secret-reading entitlements and no IP allow list"],
    ticket:
      "SEC-418 · The posture scan flags a CI/CD client (planted as vs-learn-nhi-ci-client-…-ci, disabled) that can take over the tenant. The pipeline only deploys applications. Scope it down.",
    steps: [
      { text: "Run the Posture Auditor on your tenant and expand the critical finding on the vs-learn CI client.", href: "/posture" },
      { text: "Open the API clients tab and look at which entitlements are red (takeover) and orange (reads secrets)." },
      { text: "On the Workbench Hub, edit the vs-learn CI client: keep manageAppAccessAdmin, remove the rest, and add the allow list 10.20.0.0/16.", href: "/" },
      { text: "Rescan and confirm the finding is gone. Then run the check." },
    ],
    checks: [
      { id: "nhi-ci-no-takeover", label: "No takeover entitlement (NHI-001)" },
      { id: "nhi-ci-no-secrets", label: "Can't read other clients' secrets (NHI-003)" },
      { id: "nhi-ci-ip-pinned", label: "Pinned to an IP allow list (NHI-002)" },
      { id: "nhi-ci-still-deploys", label: "Still holds manageAppAccessAdmin, so the pipeline can deploy" },
    ],
    seed: (ctx) => plantClient(ctx, "ci", { description: "Legacy Jenkins pipeline client.", entitlements: CI_ENTITLEMENTS }),
    liveChecks: {
      "nhi-ci-no-takeover": onClient("ci", (c) => (ruleIds(c).includes("NHI-001") ? fail("It still holds an entitlement that can take over the tenant (NHI-001).") : pass())),
      "nhi-ci-no-secrets": onClient("ci", (c) => (ruleIds(c).includes("NHI-003") ? fail("It can still read other clients' secrets (NHI-003).") : pass())),
      "nhi-ci-ip-pinned": onClient("ci", (c) => (ruleIds(c).includes("NHI-002") || !pinned(c) ? fail("Add an IP allow list (for example the build network 10.20.0.0/16).") : pass())),
      "nhi-ci-still-deploys": onClient("ci", (c) =>
        c.entitlements.includes("manageAppAccessAdmin") ? pass() : fail("The pipeline deploys applications, so it still needs manageAppAccessAdmin.")
      ),
    },
  },

  "lab-agent-client": {
    endpoints: [...CLIENT_ENDPOINTS],
    creates: ["One disabled API client (vs-learn-…-agent) for an AI assistant, with manage and secret-reading entitlements"],
    ticket:
      "SEC-512 · The support team's AI assistant (its client is planted as vs-learn-agent-client-…-agent, disabled) only troubleshoots attributes and sign-ins, but its client can change users and read secrets. Lock it down so it can only do its job.",
    steps: [
      { text: "On the Workbench Hub, open API clients and find the vs-learn agent client.", href: "/" },
      { text: "Keep only the read entitlements its job needs: attributes and events. Remove manage* and *AndClientSecret." },
      { text: "Add an IP allow list for the host Verify Studio runs on." },
      { text: "On the MCP page, make sure no live tenant allows personal data.", href: "/mcp" },
      { text: "In the tool runner, call a tool on a tenant that isn't enabled and find the refusal in the audit." },
    ],
    checks: [
      { id: "agent-read-only", label: "The agent's client has only read entitlements" },
      { id: "agent-still-works", label: "It can still read attributes and events" },
      { id: "agent-ip-pinned", label: "It's pinned to an IP allow list" },
      { id: "agent-no-personal-data", label: "No live tenant lets agents read personal data" },
      { id: "agent-refusal-seen", label: "A refused call is in the MCP audit" },
    ],
    seed: (ctx) => plantClient(ctx, "agent", { description: "Support Copilot (MCP).", entitlements: AGENT_ENTITLEMENTS }),
    liveChecks: {
      "agent-read-only": onClient("agent", (c) => {
        const bad = c.entitlements.filter((e) => classifyEntitlement(e) !== "read");
        return bad.length ? fail(`Still able to change the tenant or read secrets: ${bad.join(", ")}.`) : pass();
      }),
      "agent-still-works": onClient("agent", (c) => {
        const lacking = AGENT_NEEDS.filter((n) => !n.anyOf.some((e) => c.entitlements.includes(e)));
        return lacking.length ? fail(`The assistant can no longer call ${lacking.map((n) => n.api).join(" and ")}.`) : pass();
      }),
      "agent-ip-pinned": onClient("agent", (c) => (pinned(c) ? pass() : fail("Pin the client to the Verify Studio host with an IP allow list."))),
      "agent-no-personal-data": async () => {
        const open = Object.values(getMcpPolicy().tenants).filter((g) => g.enabled && g.personalData);
        return open.length ? fail("A live tenant still lets agents read personal data (events and token claims).") : pass();
      },
      "agent-refusal-seen": async (ctx) => {
        const since = Date.parse(ctx.session.startedAt);
        return recentMcpAudit(300).some((e) => e.outcome === "refused" && Date.parse(e.at) >= since)
          ? pass()
          : fail("Call a tool the policy refuses (for example on a tenant that isn't enabled) and find it in the MCP audit.");
      },
    },
  },
};
