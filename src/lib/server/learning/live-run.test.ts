import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MissionOrLab } from "@/lib/learning/content-types";
import { findLearningItem, isPracticeItem } from "@/lib/learning/content";
import { emptyProgress, markCompleted, markLiveCompleted, markStarted } from "@/lib/learning/progress";
import {
  __resetLearningSessionsForTests,
  getOpenSession,
  isLabOwnedResource,
  listLeftoverSessions,
  recordLiveEvidence,
  startSession,
  updateSession,
} from "@/lib/server/learning/session";
import { __resetSafeModeForTests, unlockTenantWrites } from "@/lib/server/safe-mode";

const calls: { method: string; path: string }[] = [];
const tenants: Record<string, { id: string; label: string; environment: "Dev" | "Stage" | "Prod"; clientId: string }> = {
  dev: { id: "dev", label: "Dev tenant", environment: "Dev", clientId: "cid-dev" },
  prod: { id: "prod", label: "Acme Prod", environment: "Prod", clientId: "cid-prod" },
};

vi.mock("@/lib/server/tenant-store", () => ({
  getTenantWithSecret: async (id: string) => tenants[id] ?? null,
}));
vi.mock("@/lib/server/verify-client", async () => {
  const { assertTenantWritable } = await import("@/lib/server/safe-mode");
  return {
    verifyApiRequest: async (tenantId: string, path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      assertTenantWritable(tenantId, method);
      calls.push({ method, path });
      if (path.startsWith("/v1.0/apiclients/")) return { data: { entitlements: ["readUsers"] }, headers: new Headers(), status: 200 };
      return { data: {}, headers: new Headers(), status: method === "DELETE" ? 204 : 200 };
    },
  };
});

const { livePreflight, liveStart, liveCheck, liveFinish, cleanupSession } = await import("@/lib/server/learning/live-run");
const { registerLiveItems } = await import("@/lib/server/learning/live-engine");

const item = (id: string): MissionOrLab => {
  const f = findLearningItem(id)!;
  if (!isPracticeItem(f.item)) throw new Error("not practice");
  return f.item;
};

beforeEach(() => {
  __resetLearningSessionsForTests();
  __resetSafeModeForTests();
  calls.length = 0;
});

describe("learning sessions", () => {
  it("keeps one open session per item and tenant, and tracks lab-owned ids", () => {
    const a = startSession({ itemId: "x", tenantId: "t", tenantLabel: "T" });
    updateSession(a.id, (s) => void s.seeded.push({ kind: "application", id: "app1", name: "vs-learn-x" }));
    expect(isLabOwnedResource("t", "application", "app1")).toBe(true);
    expect(isLabOwnedResource("t", "application", "real-app")).toBe(false);
    expect(isLabOwnedResource("other", "application", "app1")).toBe(false);
    const b = startSession({ itemId: "x", tenantId: "t", tenantLabel: "T" });
    expect(getOpenSession("x", "t")!.id).toBe(b.id);
    // The replaced run's resources stay listed so they can still be cleaned up.
    expect(listLeftoverSessions("t").map((s) => s.id)).toEqual([a.id]);
    expect(isLabOwnedResource("t", "application", "app1")).toBe(false);
  });

  it("records evidence only on open sessions of that tenant", () => {
    const s = startSession({ itemId: "m-explore-directory", tenantId: "t", tenantLabel: "T" });
    recordLiveEvidence("other", "user-viewed", "u1");
    recordLiveEvidence("t", "user-viewed", "u1");
    recordLiveEvidence("t", "user-viewed", "u1");
    expect(getOpenSession(s.itemId, "t")!.evidence["user-viewed"]).toEqual(["u1"]);
  });
});

describe("live progress", () => {
  it("records a live pass separately and keeps it across practice passes and restarts", () => {
    let p = markLiveCompleted(emptyProgress(), "m-explore-directory", "Dev tenant");
    expect(p.items["m-explore-directory"]).toMatchObject({ status: "started", liveTenantLabel: "Dev tenant" });
    expect(p.items["m-explore-directory"].completedAt).toBeUndefined();
    p = markStarted(p, "m-explore-directory");
    expect(p.items["m-explore-directory"].liveCompletedAt).toBeDefined();
    p = markCompleted(p, "m-explore-directory");
    expect(p.items["m-explore-directory"]).toMatchObject({ status: "completed", liveTenantLabel: "Dev tenant" });
  });
});

describe("live runs", () => {
  it("preflight reports a read-only item, its permissions and nothing to create", async () => {
    const p = await livePreflight(item("m-explore-directory"), "dev");
    expect(p).toMatchObject({ liveReady: true, writes: false, creates: [], needsTypedConfirm: false });
    expect(p.entitlements.every((e) => e.ok)).toBe(true);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("marks items without a live version as practice-only", async () => {
    const p = await livePreflight(item("lab-marketing-consent"), "dev");
    expect(p.liveReady).toBe(false);
    await expect(liveStart(item("lab-marketing-consent"), "dev")).rejects.toMatchObject({ messageId: "VS_LEARN_NOT_LIVE_READY" });
  });

  it("needs the tenant name typed on a Prod tenant, every start", async () => {
    const it0 = item("m-explore-directory");
    expect((await livePreflight(it0, "prod")).needsTypedConfirm).toBe(true);
    await expect(liveStart(it0, "prod")).rejects.toMatchObject({ status: 428, messageId: "VS_LEARN_PROD_CONFIRM" });
    await expect(liveStart(it0, "prod", "acme prod")).rejects.toMatchObject({ messageId: "VS_LEARN_PROD_CONFIRM" });
    await expect(liveStart(it0, "prod", "Acme Prod")).resolves.toMatchObject({ ok: true });
    await expect(liveStart(it0, "prod")).rejects.toMatchObject({ messageId: "VS_LEARN_PROD_CONFIRM" });
  });

  it("grades the directory mission from evidence on the open session", async () => {
    const it0 = item("m-explore-directory");
    expect((await liveCheck(it0, "dev")).results[0].detail).toMatch(/Start the live run/);
    await liveStart(it0, "dev");
    expect((await liveCheck(it0, "dev")).passed).toBe(false);
    recordLiveEvidence("dev", "user-viewed", "u-123");
    expect((await liveCheck(it0, "dev")).passed).toBe(true);
    expect(await liveFinish(it0, "dev", [])).toMatchObject({ ok: true, removed: [], kept: [] });
    expect(getOpenSession(it0.id, "dev")).toBeUndefined();
  });

  describe("with a seeding item", () => {
    const seedItem = item("m-first-oidc-app");
    beforeEach(() =>
      registerLiveItems({
        [seedItem.id]: {
          endpoints: ["applicationCreate"],
          creates: ["An OIDC application"],
          seed: async (ctx) => {
            ctx.track({ kind: "application", id: "app-1", name: ctx.name("one") });
            ctx.track({ kind: "application", id: "app-2", name: ctx.name("two") });
          },
          liveChecks: {},
        },
      })
    );

    it("refuses to seed while the tenant is read-only", async () => {
      await expect(liveStart(seedItem, "dev")).rejects.toMatchObject({ status: 423, messageId: "VS_LEARN_WRITES_LOCKED" });
      expect(getOpenSession(seedItem.id, "dev")).toBeUndefined();
    });

    it("names resources vs-learn-…, deletes only the ticked ones and keeps the rest as leftovers", async () => {
      unlockTenantWrites("dev", "test", 15);
      const r = await liveStart(seedItem, "dev");
      expect(r.seeded.map((s) => s.name).every((n) => n.startsWith("vs-learn-first-oidc-app-"))).toBe(true);
      const done = await liveFinish(seedItem, "dev", ["app-2"]);
      expect(done.removed.map((x) => x.id)).toEqual(["app-2"]);
      expect(done.kept.map((x) => x.id)).toEqual(["app-1"]);
      expect(calls.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual(["/v1.0/applications/app-2"]);
      expect(listLeftoverSessions("dev")[0].seeded.map((x) => x.id)).toEqual(["app-1"]);
    });

    it("won't delete anything that isn't a vs-learn resource", async () => {
      unlockTenantWrites("dev", "test", 15);
      const s = startSession({ itemId: seedItem.id, tenantId: "dev", tenantLabel: "Dev tenant" });
      updateSession(s.id, (x) => void x.seeded.push({ kind: "application", id: "real", name: "Payroll" }));
      const out = await cleanupSession(getOpenSession(seedItem.id, "dev")!, ["real"]);
      expect(out.ok).toBe(false);
      expect(out.failed[0].error).toMatch(/not created by a lab/);
      expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    });
  });
});

describe("leftovers", () => {
  it("cleans up a kept run later without changing when it ended", async () => {
    unlockTenantWrites("dev", "test", 15);
    const s = startSession({ itemId: "m-first-oidc-app", tenantId: "dev", tenantLabel: "Dev tenant" });
    updateSession(s.id, (x) => void x.seeded.push({ kind: "application", id: "app-9", name: "vs-learn-first-oidc-app-1" }));
    await cleanupSession(getOpenSession("m-first-oidc-app", "dev")!, []);
    const [left] = listLeftoverSessions("dev");
    const endedAt = left.endedAt;
    const out = await cleanupSession(left, ["app-9"]);
    expect(out.removed.map((r) => r.id)).toEqual(["app-9"]);
    expect(listLeftoverSessions("dev")).toEqual([]);
    expect(left.endedAt).toBe(endedAt);
  });
});
