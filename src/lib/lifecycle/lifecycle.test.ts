import { describe, expect, it } from "vitest";
import { toCampaignView, toLifecycleView } from "./model";
import { leaverOutcome, reviewLifecycle } from "./leaver";
import { getSandboxState, loadSandboxScenario } from "@/lib/server/sandbox/state";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { runChecks } from "@/lib/server/learning/checks";
import { recordToRequest } from "@/lib/server/app-edit";
import { CRM_APP_ID } from "@/lib/server/sandbox/lifecycle";

type J = Record<string, unknown>;
const live = { _id: "1", name: "Live app", provisioning: { provisioningState: "disabled", policies: { provPolicy: "disabled", deProvPolicy: "disabled", deProvAction: "delete", passwordSync: "disabled", gracePeriod: 30, adoptionPolicy: { matchingAttributes: [], remediationPolicy: {} } }, reverseAttributeMappings: [] } };
const req = (method: string, path: string, body?: object) => handleSandboxRequest(method, path, body ? JSON.stringify(body) : "");

describe("lifecycle view and leaver outcomes", () => {
  it("reads the live shape", () => {
    expect(toLifecycleView(live)).toMatchObject({ appId: "1", provisioning: false, deprovisioning: false, deprovAction: "delete", gracePeriod: 30, matching: [] });
  });
  it("follows IBM's documented outcomes", () => {
    const v = toLifecycleView(live);
    expect(leaverOutcome(v, "entitlement-removed").outcome).toBe("kept");
    const on = { ...v, provisioning: true };
    expect(leaverOutcome(on, "entitlement-removed").text).toContain("stays active");
    expect(leaverOutcome(on, "user-disabled").outcome).toBe("suspended");
    expect(leaverOutcome({ ...on, deprovisioning: true }, "entitlement-removed").text).toContain("deleted after 30 days");
    expect(leaverOutcome({ ...on, deprovisioning: true, deprovAction: "suspend" }, "entitlement-removed").outcome).toBe("suspended");
    expect(leaverOutcome({ ...on, deprovisioning: true, deprovAction: "weird" }, "entitlement-removed").outcome).toBe("unknown");
  });
  it("reviews apps and campaigns", () => {
    const v = { ...toLifecycleView(live), provisioning: true, stats: { total: 3, compliant: 0, nonCompliant: 0, unmatched: 3, orphan: 0, unmanaged: 0, failed: 0 } };
    const ids = reviewLifecycle([v], [toCampaignView({ id: "c", name: "Q", overdueAction: "approveAll" })]).map((f) => f.id);
    expect(ids).toEqual(["LC-DEPROV-OFF", "LC-NO-ADOPTION", "CERT-APPROVE-ALL"]);
    expect(reviewLifecycle([toLifecycleView(live)], null)).toEqual([]);
  });
});

describe("leaver lab", () => {
  const failed = () => runChecks("lab-leaver-keeps-access")!.results.filter((r) => !r.passed).map((r) => r.id).sort();
  const fixPolicy = () => {
    const rec = req("GET", `/v1.0/applications/${CRM_APP_ID}`).data as J;
    const body = recordToRequest(rec);
    const pol = ((body.provisioning as J).policies as J);
    pol.deProvPolicy = "enabled";
    pol.adoptionPolicy = { ...(pol.adoptionPolicy as J), matchingAttributes: [{ sourceId: "attr-email", targetName: "Email" }] };
    return req("PUT", `/v1.0/applications/${CRM_APP_ID}`, body);
  };

  it("starts failing; fixing policy, syncing and the campaign passes", () => {
    loadSandboxScenario("leaver-keeps-access");
    expect(failed()).toEqual(["lc-adoption", "lc-campaign-safe", "lc-deprov-on", "lc-leaver-suspended"]);
    const stats = (req("GET", `/v1.0/applications/${CRM_APP_ID}/accounts?accountStats=true`).data as J).complianceStats as J;
    expect(stats.totalUnmatchedCount).toBe(5);
    expect(fixPolicy().status).toBe(200);
    expect(req("POST", `/v1.0/applications/${CRM_APP_ID}/reconciliation`, { action: "start" }).status).toBe(200);
    const after = (req("GET", `/v1.0/applications/${CRM_APP_ID}/accounts?accountStats=true`).data as J).complianceStats as J;
    expect(after).toMatchObject({ totalCompliantCount: 4, totalOrphanCount: 1, totalUnmatchedCount: 0 });
    expect(req("PUT", "/v2.0/campaigns/camp-q-crm", { overdueAction: "doNothing" }).status).toBe(200);
    expect(failed()).toEqual([]);
    const accts = getSandboxState().lifecycle.accounts[CRM_APP_ID];
    expect(accts.find((a) => a.userName.startsWith("david"))!.status).toBe("SUSPENDED");
    expect(accts.find((a) => a.userName.startsWith("svc-"))!.status).toBe("ACTIVE");
  });

  it("rejects bad values and fails over-fixes", () => {
    loadSandboxScenario("leaver-keeps-access");
    expect(req("PUT", "/v2.0/campaigns/camp-q-crm", { overdueAction: "deleteEverything" }).status).toBe(400);
    expect(req("POST", `/v1.0/applications/${CRM_APP_ID}/reconciliation`, {}).status).toBe(400);
    // Remove everyone's entitlement, then sync with deprovisioning on: employees lose accounts.
    fixPolicy();
    getSandboxState().apps.find((a) => a.id === CRM_APP_ID)!.entitledGroupIds = [];
    req("POST", `/v1.0/applications/${CRM_APP_ID}/reconciliation`, { action: "start" });
    expect(failed()).toContain("lc-employees-active");
  });
});
