import { beforeEach, describe, expect, it } from "vitest";
import { ADMIN_101, LEARNING_PATHS, findLearningItem, isPracticeItem } from "@/lib/learning/content";
import { CONCEPTS } from "@/lib/concepts";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { loadSandboxScenario } from "@/lib/server/sandbox/state";
import { knownCheckIds, runChecks } from "./checks";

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
