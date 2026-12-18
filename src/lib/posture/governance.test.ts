import { describe, expect, it } from "vitest";
import { runPosture } from "@/lib/posture/engine";
import { POSTURE_RULES } from "@/lib/posture/rules";
import { GOVERNANCE_RULES } from "@/lib/posture/rules-governance";
import { toFeed, unreadableFeed, type PostureFeeds } from "@/lib/posture/feeds";
import type { PostureInput } from "@/lib/posture/types";

const base = (feeds?: PostureFeeds): PostureInput => ({
  tenantLabel: "T",
  tenantUrl: "https://t.verify.ibm.com",
  isDemo: true,
  apps: [],
  appsAccessible: true,
  apiClients: [],
  apiClientsAccessible: true,
  policies: { accessible: true, total: 0, custom: 0 },
  events: { accessible: true, total: 0, failures: 0 },
  feeds,
});
const clean = { accessible: true, findings: [] };

describe("governance posture feeds", () => {
  it("every governance rule is unique, sourced and reads a feed", () => {
    const ids = POSTURE_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of GOVERNANCE_RULES) {
      expect(r.feed, r.id).toBeDefined();
      expect(r.studioHref, r.id).toMatch(/^\/(identity-sources|lifecycle|privacy)$/);
      expect(r.sources.length, r.id).toBeGreaterThan(0);
    }
  });

  it("toFeed keeps high/medium/low, drops info, and names the resource", () => {
    const f = toFeed(
      [
        { id: "IDS-SECRET-READABLE", severity: "medium", sourceId: "s1", title: "GitHub: secret", detail: "d" },
        { id: "IDS-SOCIAL-HIDDEN", severity: "info", sourceId: "s1", title: "x", detail: "d" },
        { id: "IDS-NONE", severity: "high", title: "none", detail: "d" },
      ],
      (x) => x.sourceId,
      new Map([["s1", "GitHub"]])
    );
    expect(f.findings.map((x) => [x.id, x.resourceName])).toEqual([["IDS-SECRET-READABLE", "GitHub"], ["IDS-NONE", "Tenant"]]);
  });

  it("no feeds: governance rules are skipped and the score is unchanged", () => {
    const without = runPosture(base());
    expect(without.pillarScores.governance).toBeNull();
    expect(without.rules.filter((r) => r.pillar === "governance").every((r) => r.status === "skipped")).toBe(true);
    const withClean = runPosture(base({ idsources: clean, lifecycle: clean, privacy: clean }));
    expect(withClean.pillarScores.governance).toBe(100);
    expect(withClean.score).toBe(without.score);
  });

  it("an unreadable feed skips only its rules, with the reason", () => {
    const r = runPosture(base({ idsources: clean, lifecycle: unreadableFeed("Couldn't be read (403). Needs manageAppAccessAdmin."), privacy: clean }));
    const lc = r.rules.find((x) => x.ruleId === "LC-DEPROV-OFF")!;
    expect(lc.status).toBe("skipped");
    expect(lc.skippedReason).toContain("manageAppAccessAdmin");
    expect(r.rules.find((x) => x.ruleId === "IDS-NONE")!.status).toBe("passed");
  });

  it("module findings become posture findings with the Studio link", () => {
    const lifecycle = toFeed([{ id: "LC-DEPROV-OFF", severity: "high", appId: "a1", title: "CRM: leavers keep accounts", detail: "d" }], (x) => x.appId, new Map([["a1", "CRM"]]));
    const r = runPosture(base({ idsources: clean, lifecycle, privacy: clean }));
    const f = r.findings.find((x) => x.ruleId === "LC-DEPROV-OFF")!;
    expect(f).toMatchObject({ key: "LC-DEPROV-OFF:a1", resourceName: "CRM", resourceType: "App Lifecycle", pillar: "governance", studioHref: "/lifecycle" });
    expect(r.pillarScores.governance).toBe(88);
  });
});

describe("sandbox end to end (Phase 7 scenarios → posture)", () => {
  it("each scenario's problem shows up in the Posture Auditor", async () => {
    const { loadSandboxScenario } = await import("@/lib/server/sandbox/state");
    const { collectPostureInput } = await import("@/lib/server/posture-collect");
    const run = async (s: Parameters<typeof loadSandboxScenario>[0]) => {
      loadSandboxScenario(s);
      const { input } = await collectPostureInput("__demo__");
      return runPosture({ ...input, tenantLabel: "S", tenantUrl: "https://x", isDemo: true });
    };
    const gov = (r: Awaited<ReturnType<typeof run>>) => r.findings.filter((f) => f.pillar === "governance").map((f) => f.ruleId);
    const healthy = await run("healthy");
    expect(healthy.rules.filter((r) => r.pillar === "governance").every((r) => r.status !== "skipped")).toBe(true);
    expect(gov(await run("leaver-keeps-access"))).toEqual(expect.arrayContaining(["LC-DEPROV-OFF", "CERT-APPROVE-ALL"]));
    expect(gov(await run("marketing-consent-bypass"))).toEqual(expect.arrayContaining(["PRIV-RULE-SHADOWED", "PRIV-ALLOW-IGNORES-CONSENT", "PRIV-PRECHECKED"]));
    expect(gov(await run("idp-public-signup"))).toContain("IDS-SOCIAL-JIT");
    for (const s of ["leaver-keeps-access", "marketing-consent-bypass", "idp-public-signup"] as const) {
      expect(gov(await run(s)).length).toBeGreaterThan(gov(healthy).length);
    }
  });
});
