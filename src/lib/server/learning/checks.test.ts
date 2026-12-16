import { beforeEach, describe, expect, it } from "vitest";
import { ADMIN_101, LEARNING_PATHS, findLearningItem, isPracticeItem } from "@/lib/learning/content";
import { CONCEPTS } from "@/lib/concepts";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { getSandboxState, loadSandboxScenario } from "@/lib/server/sandbox/state";
import { knownCheckIds, runChecks } from "./checks";
import { applyEdit, recordToRequest } from "@/lib/server/app-edit";

const start = (itemId: string) => {
  const found = findLearningItem(itemId)!;
  if (!isPracticeItem(found.item)) throw new Error("not practice");
  loadSandboxScenario(found.item.scenario);
};

const createApp = (props: Record<string, unknown>, pkce = "true") =>
  handleSandboxRequest(
    "POST",
    "/v1.0/applications",
    JSON.stringify({
      templateId: "1",
      provisioning: {},
      name: `App ${Math.random()}`,
      providers: { sso: { userOptions: "oidc" }, oidc: { requirePkceVerification: pkce, properties: props } },
    })
  );

describe("learning content", () => {
  it("meets the Phase 1 exit bar: Admin 101 has ≥3 missions/labs, ≥2 labs and a quiz", () => {
    const kinds = ADMIN_101.items.map((i) => i.kind);
    expect(kinds.filter((k) => k === "mission" || k === "lab").length).toBeGreaterThanOrEqual(3);
    expect(kinds.filter((k) => k === "lab").length).toBeGreaterThanOrEqual(2);
    expect(kinds).toContain("quiz");
  });

  it("has unique item IDs, a check function for every check, sources and three hint tiers", () => {
    const ids = LEARNING_PATHS.flatMap((p) => p.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    const known = new Set(knownCheckIds());
    for (const item of LEARNING_PATHS.flatMap((p) => p.items)) {
      expect(item.sources.length).toBeGreaterThan(0);
      if (isPracticeItem(item)) {
        for (const c of item.checks) expect(known.has(c.id), c.id).toBe(true);
        expect(item.hints.nudge && item.hints.pointer && item.hints.solution).toBeTruthy();
      }
    }
  });

  it("quiz answers exist and concept IDs resolve", () => {
    for (const item of LEARNING_PATHS.flatMap((p) => p.items)) {
      if (item.kind !== "quiz") continue;
      for (const q of item.questions) {
        expect(q.options.map((o) => o.id)).toContain(q.correct);
        if (q.conceptId) expect(CONCEPTS[q.conceptId], q.conceptId).toBeDefined();
      }
    }
  });
});

describe("auto-checks", () => {
  beforeEach(() => loadSandboxScenario("demo-classic"));

  it("refuse to pass when the practice tenant is on the wrong scenario", () => {
    const r = runChecks("lab-locked-out")!;
    expect(r.scenarioMatches).toBe(false);
    expect(r.passed).toBe(false);
  });

  it("OIDC mission: fails before work, fails for a bad app, passes for a good one", () => {
    start("m-first-oidc-app");
    expect(runChecks("m-first-oidc-app")!.passed).toBe(false);

    createApp({ grantTypes: { authorizationCode: "true", ropc: "true" }, redirectUris: ["http://evil.example.com/*"] }, "false");
    const bad = runChecks("m-first-oidc-app")!;
    expect(bad.passed).toBe(false);
    expect(bad.results.find((r) => r.id === "app-created")!.passed).toBe(true);
    expect(bad.results.find((r) => r.id === "app-pkce")!.passed).toBe(false);

    createApp({ grantTypes: { authorizationCode: "true" }, redirectUris: ["http://localhost:5173/callback"], doNotGenerateClientSecret: "true" });
    expect(runChecks("m-first-oidc-app")!.passed).toBe(true);
  });

  it("pre-existing scenario apps don't count as the learner's work", () => {
    start("m-first-oidc-app");
    expect(runChecks("m-first-oidc-app")!.results.find((r) => r.id === "app-created")!.passed).toBe(false);
  });

  it("directory mission passes after a user profile is read", () => {
    start("m-explore-directory");
    expect(runChecks("m-explore-directory")!.passed).toBe(false);
    handleSandboxRequest("GET", "/v2.0/Users/demo-u-priya");
    expect(runChecks("m-explore-directory")!.passed).toBe(true);
  });

  it("lockout lab: unlock passes; wiping factors fails the 'smallest fix' check", () => {
    start("lab-locked-out");
    const unlock = JSON.stringify({
      Operations: [
        { op: "replace", path: "active", value: true },
        { op: "remove", path: "urn:ietf:params:scim:schemas:extension:ibm:2.0:User:pwdAccountLockedTime" },
      ],
    });
    handleSandboxRequest("PATCH", "/v2.0/Users/demo-u-marcus", unlock);
    expect(runChecks("lab-locked-out")!.passed).toBe(true);

    handleSandboxRequest("DELETE", "/v2.0/factors/smsotp/fac-marcus-sms");
    const over = runChecks("lab-locked-out")!;
    expect(over.passed).toBe(false);
    expect(over.results.find((r) => r.id === "marcus-factors-kept")!.passed).toBe(false);
  });

  it("lost-device lab: deleting only the lost TOTP passes; deleting backups fails", () => {
    start("lab-lost-device");
    handleSandboxRequest("DELETE", "/v2.0/factors/totp/fac-marcus-totp");
    expect(runChecks("lab-lost-device")!.passed).toBe(true);
    handleSandboxRequest("DELETE", "/v2.0/factors/emailotp/fac-marcus-email");
    expect(runChecks("lab-lost-device")!.passed).toBe(false);
  });

  it("ROPC lab passes once the legacy app is gone", () => {
    start("lab-ropc-app");
    expect(runChecks("lab-ropc-app")!.passed).toBe(false);
    handleSandboxRequest("DELETE", "/v1.0/applications/app-demo-legacy-ropc");
    expect(runChecks("lab-ropc-app")!.passed).toBe(true);
  });

  it("returns null for quizzes and unknown items", () => {
    expect(runChecks("quiz-admin-101")).toBeNull();
    expect(runChecks("nope")).toBeNull();
  });
});

describe("API-client path checks", () => {
  const putBot = (entitlements: string[]) =>
    handleSandboxRequest(
      "PUT",
      "/v1.0/apiclients/demo-apic-helpdesk",
      JSON.stringify({ clientName: "Helpdesk Unlock Bot", enabled: true, entitlements, ipFilterOp: "allow", ipFilters: ["198.51.100.20/32"] })
    );

  it("403 lab: narrow fix passes, high-risk fix and dropped read fail", () => {
    start("lab-missing-entitlement");
    expect(runChecks("lab-missing-entitlement")!.passed).toBe(false);
    putBot(["readUsers", "manageUsers"]);
    const risky = runChecks("lab-missing-entitlement")!;
    expect(risky.passed).toBe(false);
    expect(risky.results.find((r) => r.id === "bot-no-high-risk")!.passed).toBe(false);
    putBot(["updateAnyUser"]);
    expect(runChecks("lab-missing-entitlement")!.results.find((r) => r.id === "bot-can-read-users")!.passed).toBe(false);
    putBot(["readUsers", "updateAnyUser"]);
    expect(runChecks("lab-missing-entitlement")!.passed).toBe(true);
  });

  it("least-privilege mission: needs read-only rights and an IP allow-list", () => {
    start("m-least-privilege-client");
    const post = (b: Record<string, unknown>) => handleSandboxRequest("POST", "/v1.0/apiclients", JSON.stringify({ enabled: true, ...b }));
    post({ clientName: "Reporting Reader", entitlements: ["readUserGroups", "manageGroups"] });
    expect(runChecks("m-least-privilege-client")!.passed).toBe(false);
    start("m-least-privilege-client");
    post({ clientName: "Reporting Reader", entitlements: ["readUserGroups"] });
    expect(runChecks("m-least-privilege-client")!.results.find((r) => r.id === "lp-client-ip-pinned")!.passed).toBe(false);
    start("m-least-privilege-client");
    post({ clientName: "Reporting Reader", entitlements: ["readUserGroups"], ipFilterOp: "allow", ipFilters: ["203.0.113.0/24"] });
    expect(runChecks("m-least-privilege-client")!.passed).toBe(true);
  });
});

describe("App Wizard lab checks", () => {
  const edit = (id: string, e: Record<string, unknown>) => {
    const rec = handleSandboxRequest("GET", `/v1.0/applications/${id}`).data as Record<string, unknown>;
    const body = applyEdit(recordToRequest(rec), e as never).body!;
    return handleSandboxRequest("PUT", `/v1.0/applications/${id}`, JSON.stringify(body));
  };
  const ent = (id: string, b: unknown) =>
    handleSandboxRequest("POST", `/v1.0/owner/applications/${id}/entitlements`, JSON.stringify(b));

  it("redirect lab: wildcard fails, keeping the old URI fails, exact fix passes", () => {
    start("lab-redirect-mismatch");
    expect(runChecks("lab-redirect-mismatch")!.passed).toBe(false);
    expect(edit("app-demo-expense", { kind: "redirectUris", redirectUris: ["https://expenses.acme.com/*"] }).status).toBe(200);
    expect(runChecks("lab-redirect-mismatch")!.passed).toBe(false);
    edit("app-demo-expense", { kind: "redirectUris", redirectUris: ["https://expenses.acme.com/auth/callback", "https://expenses.acme-corp.com/callback/"] });
    const r = runChecks("lab-redirect-mismatch")!;
    expect(r.results.map((x) => x.passed)).toEqual([true, false]);
    edit("app-demo-expense", { kind: "redirectUris", redirectUris: ["https://expenses.acme.com/auth/callback"] });
    expect(runChecks("lab-redirect-mismatch")!.passed).toBe(true);
  });

  it("entitlement lab: birthright over-fix fails, the sales group passes", () => {
    start("lab-not-entitled");
    expect(runChecks("lab-not-entitled")!.passed).toBe(false);
    ent("app-demo-crm", { birthRightAccess: true });
    const wide = runChecks("lab-not-entitled")!;
    expect(wide.results.map((x) => x.passed)).toEqual([true, false]);
    ent("app-demo-crm", { birthRightAccess: false, additions: [{ assignee: { subjectId: "grp-sales", subjectType: "group" } }] });
    expect(runChecks("lab-not-entitled")!.passed).toBe(true);
    expect(ent("app-demo-crm", { additions: [{ assignee: { subjectId: "nope", subjectType: "group" } }] }).status).toBe(404);
    expect(ent("app-demo-crm", { additions: [{ assignee: { subjectId: "x", subjectType: "robot" } }] }).status).toBe(400);
  });

  it("NameID lab: format alone isn't enough; email format from email passes", () => {
    start("lab-wrong-nameid");
    expect(runChecks("lab-wrong-nameid")!.passed).toBe(false);
    edit("app-demo-payroll", { kind: "samlNameId", defaultNameIdFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress", subjectAttributeId: "attr-uid" });
    expect(runChecks("lab-wrong-nameid")!.passed).toBe(false);
    edit("app-demo-payroll", { kind: "samlNameId", defaultNameIdFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress", subjectAttributeId: "attr-email" });
    expect(runChecks("lab-wrong-nameid")!.passed).toBe(true);
  });

  it("deleting the broken app does not pass a lab", () => {
    start("lab-redirect-mismatch");
    handleSandboxRequest("DELETE", "/v1.0/applications/app-demo-expense");
    expect(runChecks("lab-redirect-mismatch")!.passed).toBe(false);
  });
});

describe("Directory filter lab checks", () => {
  const scim = (filter: string) =>
    handleSandboxRequest("GET", `/v2.0/Users?${new URLSearchParams({ filter, count: "25" }).toString()}`);
  const results = () => runChecks("lab-scim-filters")!.results.map((r) => r.passed);

  it("any filter that returns exactly the right users passes", () => {
    start("lab-scim-filters");
    expect(results()).toEqual([false, false, false]);
    scim('emails ew "@partner-vendor.io"'); // happens to give the same set: still correct
    scim('urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department sw "Enterprise Sales" and active eq "true"');
    scim('memberOf eq "grp-admins"');
    expect(results()).toEqual([true, true, true]);
  });

  it("too-broad filters and undocumented operators fail", () => {
    start("lab-scim-filters");
    scim('userName pr'); // everyone
    scim('urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department co "Sales" and active eq "true"'); // right set, 'co'
    scim('memberOf eq "Verify-Admins"'); // name, not id: nobody
    expect(results()).toEqual([false, false, false]);
  });

  it("the practice tenant pages and counts like Verify", () => {
    start("lab-scim-filters");
    const p1 = handleSandboxRequest("GET", "/v2.0/Users?count=2").data as { totalResults: number; itemsPerPage: number; startIndex: number };
    const p2 = handleSandboxRequest("GET", "/v2.0/Users?count=2&startIndex=3").data as { Resources: { id: string }[]; startIndex: number };
    expect(p1).toMatchObject({ totalResults: 4, itemsPerPage: 2, startIndex: 1 });
    expect(p2.startIndex).toBe(3);
    expect(p2.Resources).toHaveLength(2);
    const bad = handleSandboxRequest("GET", `/v2.0/Users?filter=${encodeURIComponent("userName = x")}`);
    expect(bad.status).toBe(400);
    expect((bad.data as { scimType: string }).scimType).toBe("invalidFilter");
  });
});

describe("Helpdesk lab checks", () => {
  it("passkey lab: only the stolen passkey, with ticket and callback in the server log", () => {
    start("lab-passkey-stolen");
    const res = () => runChecks("lab-passkey-stolen")!.results.map((r) => r.passed);
    expect(res()).toEqual([false, true, false]);
    // Deleting via the wrong documented path is refused by the practice tenant.
    expect(handleSandboxRequest("DELETE", "/v2.0/factors/totp/fac-elena-fido2").status).toBe(404);
    handleSandboxRequest("DELETE", "/v2.0/factors/fido2/registrations/fac-elena-fido2");
    expect(res()).toEqual([true, true, false]); // not in the helpdesk log
    getSandboxState().helpdesk.audit.push({
      at: new Date().toISOString(), tenantId: "__demo__", sandbox: true, phase: "executed", action: "delete_factor",
      userId: "demo-u-elena", factorId: "fac-elena-fido2", ticket: "INC-1187",
      verification: "Called back on the number in the HR record (not the number they called from)",
    });
    expect(res()).toEqual([true, true, true]);
  });

  it("drills pass only on the safe decision", () => {
    start("lab-vishing-drills");
    const st = getSandboxState();
    st.helpdesk.drills = { "urgent-exec": "proceed", "second-call": "refuse-escalate", "verified-callback": "proceed" };
    expect(runChecks("lab-vishing-drills")!.results.map((r) => r.passed)).toEqual([false, true, true]);
  });
});
