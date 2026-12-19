/**
 * L2 checks graded against the practice tenant's fake Verify API, which serves
 * the same REST shapes as a real tenant: apps and API clients are created
 * through it exactly as Studio's routes would on a live tenant.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { findLearningItem, isPracticeItem } from "@/lib/learning/content";
import type { MissionOrLab } from "@/lib/learning/content-types";
import { getLiveItem, runLiveChecks, type LiveCheckContext } from "@/lib/server/learning/live-engine";
import "@/lib/server/learning/live-items";
import { __resetLearningSessionsForTests, startSession, updateSession, getSession } from "@/lib/server/learning/session";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { loadSandboxScenario } from "@/lib/server/sandbox/state";

const item = (id: string) => {
  const f = findLearningItem(id)!;
  if (!isPracticeItem(f.item)) throw new Error("not practice");
  return f.item as MissionOrLab;
};

function ctxFor(itemId: string): LiveCheckContext {
  const s = startSession({ itemId, tenantId: "t1", tenantLabel: "T" });
  return {
    tenantId: "t1",
    session: s,
    get: async <T,>(p: string) => {
      const r = handleSandboxRequest("GET", p);
      if (r.status >= 400) throw { status: r.status };
      return r.data as T;
    },
  };
}

async function begin(itemId: string) {
  const ctx = ctxFor(itemId);
  const baseline = await getLiveItem(itemId)!.baseline!(ctx);
  updateSession(ctx.session.id, (s) => void (s.baseline = baseline));
  return { ...ctx, session: getSession(ctx.session.id)! };
}

const passed = async (itemId: string, ctx: LiveCheckContext) =>
  Object.fromEntries((await runLiveChecks(item(itemId), ctx)).map((r) => [r.id, r.passed]));

const createApp = (name: string, props: Record<string, unknown>, pkce = "true") =>
  handleSandboxRequest(
    "POST",
    "/v1.0/applications",
    JSON.stringify({ templateId: "1", provisioning: {}, name, providers: { sso: { userOptions: "oidc" }, oidc: { requirePkceVerification: pkce, properties: props } } })
  );

beforeEach(() => {
  __resetLearningSessionsForTests();
  loadSandboxScenario("healthy");
});

describe("L2: first OIDC app on a live tenant", () => {
  it("ignores apps that existed before Start and grades the new one", async () => {
    createApp("Old app", { grantTypes: { ropc: "true" }, redirectUris: [] });
    const ctx = await begin("m-first-oidc-app");
    expect((await passed("m-first-oidc-app", ctx))["app-created"]).toBe(false);
    createApp("vs-learn-bad", { grantTypes: { authorizationCode: "true", implicit: "true" }, redirectUris: ["https://*.example.com/cb"] }, "false");
    const bad = await passed("m-first-oidc-app", ctx);
    expect(bad).toMatchObject({ "app-created": true, "app-pkce": false, "app-redirect": false, "app-no-ropc": false });
    createApp("My SPA", { grantTypes: { authorizationCode: "true" }, redirectUris: ["https://spa.example.com/callback"] });
    expect(Object.values(await passed("m-first-oidc-app", ctx)).every(Boolean)).toBe(true);
    const adopted = await getLiveItem("m-first-oidc-app")!.adopt!(ctx);
    expect(adopted.map((r) => r.name).sort()).toEqual(["My SPA", "vs-learn-bad"]);
  });
});

describe("L2: least-privilege client on a live tenant", () => {
  const create = (body: Record<string, unknown>) => handleSandboxRequest("POST", "/v1.0/apiclients", JSON.stringify(body));

  it("grades only a new 'Reporting Reader', read-only and IP-pinned", async () => {
    const ctx = await begin("m-least-privilege-client");
    expect((await passed("m-least-privilege-client", ctx))["lp-client-created"]).toBe(false);
    create({ clientName: "Reporting Reader", entitlements: ["readUserGroups", "manageUsers"], enabled: false });
    expect(await passed("m-least-privilege-client", ctx)).toMatchObject({ "lp-client-created": true, "lp-client-read-only": false, "lp-client-ip-pinned": false });
    const adopted = await getLiveItem("m-least-privilege-client")!.adopt!(ctx);
    expect(adopted).toHaveLength(1);
    handleSandboxRequest("DELETE", `/v1.0/apiclients/${adopted[0].id}`);
    create({ clientName: "Reporting Reader", entitlements: ["readUserGroups"], ipFilterOp: "allow", ipFilters: ["203.0.113.0/24"], enabled: false });
    expect(Object.values(await passed("m-least-privilege-client", ctx)).every(Boolean)).toBe(true);
  });
});
