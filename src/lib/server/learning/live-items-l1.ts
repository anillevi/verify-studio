/**
 * L1 live items: graded on what the learner does in Studio, so nothing is
 * created on the tenant (docs/LIVE-LEARNING-PLAN.md §2 Group A).
 *
 *  - Case files (Token X-Ray, HAR) and vishing drills are built-in teaching
 *    material; a live run grades the same answers, recorded on the session.
 *  - Reading missions (flows, attribute preview) are graded from reads of the
 *    learner's own tenant.
 *  - Tour missions (no practice checks) get one live check: the learner opened
 *    the module on their tenant.
 */
import type { LiveCheckFn, LiveItem } from "@/lib/server/learning/live-engine";
import { evidenceAnswers, evidenceList } from "@/lib/server/learning/session";
import { XRAY_CASES, type XRayCaseId } from "@/lib/server/xray-cases";
import { HAR_CASES } from "@/lib/server/har-cases";
import { VISHING_DRILLS } from "@/lib/server/vishing-drills";
import { recentMcpAudit } from "@/lib/server/mcp/policy";

const pass = (detail?: string) => ({ passed: true, ...(detail ? { detail } : {}) });
const fail = (detail: string) => ({ passed: false, detail });


const NO_WRITES = { creates: [] as string[] };

function xrayItems(): Record<string, LiveItem> {
  return Object.fromEntries(
    (Object.keys(XRAY_CASES) as XRayCaseId[]).map((id) => {
      const c = XRAY_CASES[id];
      const checks: Record<string, LiveCheckFn> = {
        [`xray-${id}-inspected`]: async ({ session }) =>
          evidenceList(session, "xray-inspected").includes(id)
            ? pass("You inspected the token in Token X-Ray.")
            : fail("Open the case file in Token X-Ray and inspect its token."),
        [`xray-${id}-diagnosed`]: async ({ session }) => {
          const a = evidenceAnswers(session, "xray-diagnoses")[id];
          if (!a) return fail("Pick a diagnosis in the case file.");
          return a === c.correct ? pass("Right diagnosis.") : fail("That isn't it. Re-read the diagnostics X-Ray reported, then try another answer.");
        },
      };
      return [`lab-xray-${id}`, { ...NO_WRITES, endpoints: [], liveChecks: checks }];
    })
  );
}

function harItems(): Record<string, LiveItem> {
  const byCase: Record<string, string> = {
    redirect: "lab-har-redirect",
    entitled: "lab-har-entitled",
    "push-timeout": "lab-har-push",
    "admin-script": "lab-har-script",
  };
  const out: Record<string, LiveItem> = {};
  for (const c of HAR_CASES) {
    const itemId = byCase[c.id];
    if (!itemId) continue;
    out[itemId] = {
      ...NO_WRITES,
      endpoints: [],
      liveChecks: {
        [`har-${c.id}-opened`]: async ({ session }) =>
          evidenceList(session, "har-opened").includes(c.id) ? pass() : fail(`Open "${c.title}" in HAR Autopsy's case files.`),
        [`har-${c.id}-diagnosed`]: async ({ session }) => {
          const a = evidenceAnswers(session, "har-diagnoses")[c.id];
          if (!a) return fail("Pick a root cause and submit it.");
          return a === c.answer ? pass() : fail("Your diagnosis isn't the root cause yet.");
        },
      },
    };
  }
  return out;
}

function drillItem(): LiveItem {
  const checks: Record<string, LiveCheckFn> = {};
  for (const d of VISHING_DRILLS) {
    checks[`drill-${d.id}`] = async ({ session }) => {
      const got = evidenceAnswers(session, "drills")[d.id];
      if (!got) return fail(`Listen to "${d.title}" and decide.`);
      return got === d.answer ? pass() : fail(`Your last decision on "${d.title}" isn't the safe one.`);
    };
  }
  return { ...NO_WRITES, endpoints: [], liveChecks: checks };
}

/** Tour missions: one check, "you opened the module on your tenant". */
function tour(itemId: string, area: string, label: string, endpoints: LiveItem["endpoints"], how: string): [string, LiveItem] {
  return [
    itemId,
    {
      ...NO_WRITES,
      endpoints,
      checks: [{ id: `live-${area}-viewed`, label }],
      liveChecks: {
        [`live-${area}-viewed`]: async ({ session }) =>
          evidenceList(session, "viewed").includes(area) ? pass("Loaded from your tenant.") : fail(how),
      },
    },
  ];
}

const flowsLinted: (n: number) => LiveCheckFn =
  (n) =>
  async ({ session }) => {
    const seen = evidenceList(session, "flow-linted");
    return seen.length >= n
      ? pass(`You opened ${seen.length} flow(s) from your tenant.`)
      : fail(n === 1 ? "Open any flow from your tenant in Flow Linter." : `Open a second, different flow from your tenant (${seen.length} so far).`);
  };

export const L1_LIVE_ITEMS: Record<string, LiveItem> = {
  ...xrayItems(),
  ...harItems(),
  "lab-vishing-drills": drillItem(),
  "m-read-a-flow": {
    ...NO_WRITES,
    endpoints: ["flowsList", "flowDetails"],
    steps: [
      { text: "Open Flow Linter and pick a flow from your tenant.", href: "/flows" },
      { text: "Follow the path from Start. Which task waits for the user, and which one runs on the server?" },
      { text: "Open a second flow and find its default (no-condition) branch." },
      { text: "Come back and run the check." },
    ],
    checks: [
      { id: "flow-login-linted", label: "You opened a flow from your tenant in Flow Linter" },
      { id: "flow-reg-linted", label: "You opened a second flow and found its default branch" },
    ],
    liveChecks: { "flow-login-linted": flowsLinted(1), "flow-reg-linted": flowsLinted(2) },
  },
  "m-first-expression": {
    ...NO_WRITES,
    endpoints: ["attributePreview", "scimUsers"],
    steps: [
      { text: "Open the Attribute Function Playground and pick a user from your tenant as the test user.", href: "/attribute-functions" },
      { text: "Run user.name.givenName + \" \" + user.name.familyName. Your tenant computes it; nothing is stored." },
      { text: "Try user.emails[0].value, then user.emails.filter(e, e.type == \"work\")[0].value." },
      { text: "Come back and run the check." },
    ],
    checks: [{ id: "attrfn-previewed", label: "You ran an expression against a real user on your tenant" }],
    liveChecks: {
      "attrfn-previewed": async ({ session }) =>
        evidenceList(session, "attrfn-previewed").length
          ? pass("Your tenant computed the value (nothing was stored).")
          : fail("Pick a user from your tenant in the playground and run an expression."),
    },
  },
  "m-event-types": {
    ...NO_WRITES,
    endpoints: ["eventsSearch"],
    checks: [
      { id: "live-events-default", label: "You loaded your tenant's events with no type selected" },
      { id: "live-events-token", label: "You added the Token type and loaded again" },
    ],
    liveChecks: {
      "live-events-default": async ({ session }) =>
        evidenceList(session, "events-types").includes("default") ? pass() : fail("Load the last 24 hours with no event type selected."),
      "live-events-token": async ({ session }) =>
        evidenceList(session, "events-types").some((t) => t.split(",").includes("token"))
          ? pass()
          : fail("Select the Token type and load again."),
    },
  },
  "m-mcp-boundary": {
    ...NO_WRITES,
    endpoints: [],
    steps: [
      { text: "Open the MCP page and read the permissions: which tenants an agent may use, and which tools.", href: "/mcp" },
      { text: "In the tool runner, call verify_list_attributes with this tenant's id. If the tenant isn't enabled for agents, the call is refused: that's the boundary." },
      { text: "Open the audit below the runner and find your call, then run the check." },
    ],
    checks: [{ id: "live-mcp-call", label: "An MCP tool ran against your tenant (or was refused) and shows in the audit" }],
    liveChecks: {
      "live-mcp-call": async ({ session, tenantId }) => {
        const since = Date.parse(session.startedAt);
        const hit = recentMcpAudit(300).find((e) => e.tenantId === tenantId && Date.parse(e.at) >= since);
        if (!hit) return fail("In the MCP tool runner, call verify_list_attributes with this tenant's id, then check again.");
        return pass(
          hit.outcome === "refused"
            ? `'${hit.tool}' was refused (${hit.code ?? "policy"}): that's the boundary at work. Enable the tenant on the MCP page to allow it.`
            : `'${hit.tool}' ran: ${hit.outcome}.`
        );
      },
    },
  },
  ...Object.fromEntries([
    tour("m-theme-anatomy", "themes", "You opened Theme Studio on your tenant", ["themesList"], "Open Theme Studio with this tenant active."),
    tour("m-two-endpoints", "protocol-readiness", "You read your tenant's protocol readiness", ["applicationsList"], "Open the OAuth 2.1 & Passkey Lab with this tenant active."),
    tour("m-policy-simulator", "policies", "You loaded your tenant's access policies into the simulator", ["accessPoliciesList"], "Open the Access Policy Simulator with this tenant active."),
    tour("m-signin-map", "identity-sources", "You opened your tenant's sign-in map", [], "Open Sign-in & Identity Sources with this tenant active."),
    tour("m-leaver-map", "lifecycle", "You opened your tenant's lifecycle view", ["applicationsList"], "Open Lifecycle & Access Reviews with this tenant active."),
    tour("m-dua-trace", "privacy", "You opened your tenant's privacy policy", [], "Open Data Privacy & Consent with this tenant active."),
  ]),
};
