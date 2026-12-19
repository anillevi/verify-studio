import { beforeEach, describe, expect, it } from "vitest";
import { LEARNING_PATHS, isPracticeItem } from "@/lib/learning/content";
import { getLiveItem, liveCheckDefinitions, liveReadyItemIds, runLiveChecks } from "@/lib/server/learning/live-engine";
import "@/lib/server/learning/live-items";
import { XRAY_CASES } from "@/lib/server/xray-cases";
import { HAR_CASES } from "@/lib/server/har-cases";
import { VISHING_DRILLS } from "@/lib/server/vishing-drills";
import { auditMcpCall } from "@/lib/server/mcp/policy";
import {
  __resetLearningSessionsForTests,
  getOpenSession,
  recordLiveAnswerAnyTenant,
  recordLiveEvidence,
  recordLiveEvidenceAnyTenant,
  startSession,
} from "@/lib/server/learning/session";
import { VERIFY_API } from "@/lib/verify-api/manifest";
import { teardownKinds } from "@/lib/server/learning/live-teardown";

const items = LEARNING_PATHS.flatMap((p) => p.items).filter(isPracticeItem);
const byId = (id: string) => items.find((i) => i.id === id)!;

async function grade(itemId: string, tenantId = "t1") {
  const session = getOpenSession(itemId, tenantId)!;
  return runLiveChecks(byId(itemId), { tenantId, session, get: async () => ({}) as never });
}

beforeEach(() => __resetLearningSessionsForTests());

describe("live item registry", () => {
  it("every live item has a live check for each check it shows and only known endpoints", () => {
    for (const id of liveReadyItemIds()) {
      const item = byId(id);
      expect(item, id).toBeDefined();
      const live = getLiveItem(id)!;
      for (const c of liveCheckDefinitions(item)) expect(live.liveChecks[c.id], `${id}:${c.id}`).toBeTypeOf("function");
      for (const e of live.endpoints) expect(VERIFY_API[e], `${id}:${e}`).toBeDefined();
    }
  });

  it("L1 makes the activity-graded items live (with L0's directory mission)", () => {
    const ids = new Set(liveReadyItemIds());
    for (const id of [
      "m-explore-directory",
      "lab-xray-nonce-replay", "lab-xray-unknown-kid", "lab-xray-clock-skew", "lab-xray-missing-scope",
      "lab-har-redirect", "lab-har-entitled", "lab-har-push", "lab-har-script",
      "lab-vishing-drills", "m-read-a-flow", "m-first-expression", "m-event-types", "m-mcp-boundary",
      "m-first-oidc-app", "m-least-privilege-client",
      "lab-ropc-app", "lab-redirect-mismatch", "lab-wrong-nameid", "lab-fapi-payments",
      "lab-missing-entitlement", "lab-nhi-ci-client", "lab-agent-client", "lab-scim-filters", "lab-lost-device",
      "lab-attrfn-claim", "lab-attrfn-missing", "lab-theme-contrast", "lab-theme-login",
      "lab-policy-order", "lab-who-removed-access", "lab-locked-out", "lab-passkey-stolen", "m-theme-anatomy", "m-two-endpoints", "m-policy-simulator", "m-signin-map", "m-leaver-map", "m-dua-trace",
    ]) expect(ids.has(id), id).toBe(true);
    expect(ids.size).toBe(39);
  });

  it("only labs seed, and every seeded kind has a documented teardown", () => {
    const kinds = new Set(teardownKinds());
    for (const id of liveReadyItemIds()) {
      const live = getLiveItem(id)!;
      if (live.seed) expect(id.startsWith("lab-"), id).toBe(true);
      expect(Boolean(live.seed), `${id}: seeding items must list what they create`).toBe(live.creates.length > 0);
    }
    for (const k of ["application", "apiClient", "user", "group", "attribute", "theme", "accessPolicy"]) expect(kinds.has(k), k).toBe(true);
  });

  it("Group D labs that would change tenant-wide behaviour stay practice-only", () => {
    for (const id of ["lab-marketing-consent", "lab-leaver-keeps-access", "lab-idp-public-signup"]) expect(getLiveItem(id), id).toBeUndefined();
  });

  it("lab-not-entitled stays practice-only (the documented entitlement update returns 405 live)", () => {
    expect(getLiveItem("lab-not-entitled")).toBeUndefined();
  });
});

describe("L1 grading", () => {
  it("X-Ray: inspected plus the right diagnosis", async () => {
    startSession({ itemId: "lab-xray-clock-skew", tenantId: "t1", tenantLabel: "T" });
    expect((await grade("lab-xray-clock-skew")).map((r) => r.passed)).toEqual([false, false]);
    recordLiveEvidenceAnyTenant("xray-inspected", "clock-skew");
    const wrong = XRAY_CASES["clock-skew"].options.find((o) => o.id !== XRAY_CASES["clock-skew"].correct)!.id;
    recordLiveAnswerAnyTenant("xray-diagnoses", "clock-skew", wrong);
    expect((await grade("lab-xray-clock-skew")).map((r) => r.passed)).toEqual([true, false]);
    recordLiveAnswerAnyTenant("xray-diagnoses", "clock-skew", XRAY_CASES["clock-skew"].correct);
    expect((await grade("lab-xray-clock-skew")).every((r) => r.passed)).toBe(true);
  });

  it("HAR and drills use the same answers as practice", async () => {
    startSession({ itemId: "lab-har-push", tenantId: "t1", tenantLabel: "T" });
    startSession({ itemId: "lab-vishing-drills", tenantId: "t1", tenantLabel: "T" });
    const c = HAR_CASES.find((x) => x.id === "push-timeout")!;
    recordLiveEvidenceAnyTenant("har-opened", c.id);
    recordLiveAnswerAnyTenant("har-diagnoses", c.id, c.answer);
    for (const d of VISHING_DRILLS) recordLiveAnswerAnyTenant("drills", d.id, d.answer);
    expect((await grade("lab-har-push")).every((r) => r.passed)).toBe(true);
    expect((await grade("lab-vishing-drills")).every((r) => r.passed)).toBe(true);
  });

  it("flows need two distinct flows from the tenant; events need default then token", async () => {
    startSession({ itemId: "m-read-a-flow", tenantId: "t1", tenantLabel: "T" });
    startSession({ itemId: "m-event-types", tenantId: "t1", tenantLabel: "T" });
    recordLiveEvidence("t1", "flow-linted", "login");
    recordLiveEvidence("t1", "flow-linted", "login");
    expect((await grade("m-read-a-flow")).map((r) => r.passed)).toEqual([true, false]);
    recordLiveEvidence("t1", "flow-linted", "reg");
    expect((await grade("m-read-a-flow")).every((r) => r.passed)).toBe(true);
    recordLiveEvidence("t1", "events-types", "default");
    expect((await grade("m-event-types")).map((r) => r.passed)).toEqual([true, false]);
    recordLiveEvidence("t1", "events-types", "authentication,token");
    expect((await grade("m-event-types")).every((r) => r.passed)).toBe(true);
  });

  it("tour missions pass when the module was loaded from that tenant only", async () => {
    startSession({ itemId: "m-policy-simulator", tenantId: "t1", tenantLabel: "T" });
    recordLiveEvidence("t2", "viewed", "policies");
    expect((await grade("m-policy-simulator"))[0].passed).toBe(false);
    recordLiveEvidence("t1", "viewed", "policies");
    expect((await grade("m-policy-simulator"))[0].passed).toBe(true);
  });

  it("MCP mission passes on a call (or a refusal) for this tenant after the run started", async () => {
    startSession({ itemId: "m-mcp-boundary", tenantId: "t9", tenantLabel: "T" });
    expect((await grade("m-mcp-boundary", "t9"))[0].passed).toBe(false);
    auditMcpCall({ tool: "verify_list_attributes", tenantId: "t9", outcome: "refused", code: "VS_MCP_TENANT_OFF", args: ["tenantId"], ms: 1 });
    const [r] = await grade("m-mcp-boundary", "t9");
    expect(r.passed).toBe(true);
    expect(r.detail).toMatch(/refused/);
  });
});
