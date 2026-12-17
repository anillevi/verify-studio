import { beforeEach, describe, expect, it } from "vitest";
import { applyMappings, canonicalize, stableStringify, stripVolatileApp } from "@/lib/sync/canonical";
import { buildPlan, diffSnapshots } from "@/lib/sync/diff";
import { parseSnapshot } from "@/lib/sync/types";
import { getSandboxState, loadSandboxScenario } from "@/lib/server/sandbox/state";
import { captureSnapshot, fingerprint } from "@/lib/server/sync/capture";
import { applyPromotion, listSyncAudit, planPromotion } from "@/lib/server/sync/promote";
import { DEV_HOST, PROD_HOST, devSnapshot } from "@/lib/server/sandbox/sync-lab";

const T = "__demo__";
const META = { label: "Practice Prod", environment: "Prod", tenantUrl: "https://demo.verify.ibm.com" };
const MAPS = [{ from: DEV_HOST, to: PROD_HOST }];

describe("canonical form", () => {
  it("sorts keys and string sets so order never shows as a change", () => {
    expect(stableStringify({ b: 1, a: { d: ["y", "x"], c: true } })).toBe(stableStringify({ a: { c: true, d: ["x", "y"] }, b: 1 }));
    expect(canonicalize([{ b: 1 }, { a: 2 }])).toEqual([{ b: 1 }, { a: 2 }]); // object lists keep their order
  });
  it("drops tenant-specific fields from app bodies", () => {
    const out = stripVolatileApp({ name: "x", owners: ["u1"], authPolicy: { id: "p" }, providers: { oidc: { properties: { clientId: "c", clientSecret: "s", redirectUris: [] } } } });
    expect(JSON.stringify(out)).not.toMatch(/owners|authPolicy|clientId|clientSecret/);
  });
  it("maps environment hosts in every string", () => {
    expect(applyMappings({ u: [`${DEV_HOST}/a`] }, MAPS)).toEqual({ u: [`${PROD_HOST}/a`] });
  });
});

describe("snapshot file", () => {
  beforeEach(() => loadSandboxScenario("promotion-drift"));
  it("captures with no ids, secrets or timestamps inside resources", async () => {
    const { snapshot } = await captureSnapshot(T, META);
    const body = JSON.stringify({ ...snapshot, meta: undefined });
    expect(body).not.toMatch(/"(clientId|clientSecret|id|created|createdAt)":/);
    expect(parseSnapshot(JSON.parse(stableStringify(snapshot))).snapshot).toBeTruthy();
  });
  it("same config gives the same fingerprint regardless of capture time", async () => {
    const a = await captureSnapshot(T, META, new Date(0));
    const b = await captureSnapshot(T, META, new Date());
    expect(fingerprint(a.snapshot)).toBe(fingerprint(b.snapshot));
  });
  it("rejects files that aren't snapshots", () => {
    expect(parseSnapshot({ format: "x" }).error).toBeTruthy();
    expect(parseSnapshot({ ...devSnapshot(getSandboxState()), extra: 1 }).error).toMatch(/Unrecognized|extra/);
  });
});

describe("semantic diff and plan", () => {
  beforeEach(() => loadSandboxScenario("promotion-drift"));
  it("finds create, client update, and flags the ROPC change as weaker", async () => {
    const { snapshot: prod } = await captureSnapshot(T, META);
    const d = diffSnapshots(devSnapshot(getSandboxState()), prod, MAPS);
    const byName = Object.fromEntries(d.changes.map((c) => [c.name, c]));
    expect(byName["Orders Portal"].status).toBe("added");
    expect(byName["Invoice Viewer"].weakensSecurity).toBe(true);
    // The redirect URI differs only by host, which the mapping covers.
    expect(byName["Invoice Viewer"].fields.map((f) => f.path)).toEqual(["providers.oidc.properties.grantTypes.ropc"]);
    expect(byName["Nightly Report Job"].fields[0].security?.note).toMatch(/readReports/);
    const plan = buildPlan(d, "fp");
    expect(plan.steps.find((s) => s.name === "Orders Portal")?.call).toBe("POST /v1.0/applications");
  });
  it("without the mapping the host difference is a change", async () => {
    const { snapshot: prod } = await captureSnapshot(T, META);
    const d = diffSnapshots(devSnapshot(getSandboxState()), prod);
    expect(d.changes.find((c) => c.name === "Invoice Viewer")?.fields.some((f) => f.path.endsWith("redirectUris"))).toBe(true);
  });
  it("never plans deletes", async () => {
    const dev = devSnapshot(getSandboxState());
    delete dev.applications["Invoice Viewer"];
    const { snapshot: prod } = await captureSnapshot(T, META);
    const step = buildPlan(diffSnapshots(dev, prod, MAPS), "fp").steps.find((s) => s.name === "Invoice Viewer");
    expect(step?.action).toBe("skip");
  });
  it("kinds one side can't read are not compared", async () => {
    const { snapshot: prod } = await captureSnapshot(T, META);
    prod.status.accessPolicies = { ok: false, count: 0, warning: "403" };
    expect(diffSnapshots(devSnapshot(getSandboxState()), prod).notCompared).toEqual(["accessPolicies"]);
  });
});

describe("gated apply", () => {
  beforeEach(() => loadSandboxScenario("promotion-drift"));
  it("applies selected steps once, keeps ROPC out, and audits", async () => {
    const dev = devSnapshot(getSandboxState());
    const { planId } = await planPromotion(T, dev, META, MAPS);
    const res = await applyPromotion(T, META, {
      planId,
      stepIds: ["applications:Orders Portal", "apiClients:Nightly Report Job"],
      // More entitlements counts as weaker, so it must be accepted by name.
      acceptWeaker: ["apiClients:Nightly Report Job"],
    });
    expect(res.ok).toBe(true);
    const s = getSandboxState();
    const orders = s.apps.find((a) => a.name === "Orders Portal")!;
    expect(orders.redirectUris).toEqual([`${PROD_HOST}/orders/callback`]);
    expect(s.apiClients.find((c) => c.clientName === "Nightly Report Job")?.entitlements).toContain("readReports");
    expect(s.apps.find((a) => a.name === "Invoice Viewer")?.grantTypes).not.toContain("password");
    // Single use.
    const again = await applyPromotion(T, META, { planId, stepIds: ["applications:Orders Portal"] });
    expect(again.ok || again.messageId).toBe("VS_SYNC_PLAN_REQUIRED");
    expect(listSyncAudit(T).map((e) => e.phase)).toContain("applied");
  });
  it("refuses a weaker step unless accepted by name", async () => {
    const { planId } = await planPromotion(T, devSnapshot(getSandboxState()), META, MAPS);
    const r = await applyPromotion(T, META, { planId, stepIds: ["applications:Invoice Viewer"] });
    expect(!r.ok && r.messageId).toBe("VS_SYNC_WEAKER_UNACCEPTED");
  });
  it("refuses a stale plan when the target changed after planning", async () => {
    const { planId } = await planPromotion(T, devSnapshot(getSandboxState()), META, MAPS);
    getSandboxState().apiClients[0].description = "changed by someone else";
    const r = await applyPromotion(T, META, { planId, stepIds: ["applications:Orders Portal"] });
    expect(!r.ok && r.messageId).toBe("VS_SYNC_STALE_PLAN");
    expect(getSandboxState().apps.some((a) => a.name === "Orders Portal")).toBe(false);
  });
  it("prod-hotfix: the diff shows the hand-made redirect URI would be removed", async () => {
    loadSandboxScenario("prod-hotfix");
    const { snapshot: prod } = await captureSnapshot(T, META);
    const inv = diffSnapshots(devSnapshot(getSandboxState()), prod, MAPS).changes.find((c) => c.name === "Invoice Viewer")!;
    const f = inv.fields.find((x) => x.path.endsWith("redirectUris"))!;
    expect(f.from).toContain(`${PROD_HOST}/invoices/callback-v2`);
    expect(f.to).not.toContain(`${PROD_HOST}/invoices/callback-v2`);
  });
});

describe("change-management lab checks", () => {
  it("ROPC lab: passes with the release minus the Dev shortcut; a blind copy fails", async () => {
    const { runChecks } = await import("@/lib/server/learning/checks");
    loadSandboxScenario("promotion-drift");
    let p = await planPromotion(T, devSnapshot(getSandboxState()), META, MAPS);
    const all = p.plan.steps.filter((s) => s.action !== "skip").map((s) => s.id);
    await applyPromotion(T, META, { planId: p.planId, stepIds: all, acceptWeaker: all });
    expect(runChecks("lab-sync-ropc")?.results.find((r) => r.id === "sync-no-ropc")?.passed).toBe(false);

    loadSandboxScenario("promotion-drift");
    p = await planPromotion(T, devSnapshot(getSandboxState()), META, MAPS);
    await applyPromotion(T, META, {
      planId: p.planId,
      stepIds: ["applications:Orders Portal", "apiClients:Nightly Report Job"],
      acceptWeaker: ["apiClients:Nightly Report Job"],
    });
    expect(runChecks("lab-sync-ropc")?.passed).toBe(true);
  });
  it("hotfix lab: promoting Invoice Viewer undoes the hotfix and fails", async () => {
    const { runChecks } = await import("@/lib/server/learning/checks");
    loadSandboxScenario("prod-hotfix");
    const p = await planPromotion(T, devSnapshot(getSandboxState()), META, MAPS);
    await applyPromotion(T, META, { planId: p.planId, stepIds: ["applications:Orders Portal", "applications:Invoice Viewer"], acceptWeaker: ["applications:Invoice Viewer"] });
    expect(runChecks("lab-sync-hotfix")?.results.find((r) => r.id === "sync-hotfix-kept")?.passed).toBe(false);
  });
});
