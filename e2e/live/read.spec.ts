/**
 * Live tenant, read paths: every module's GET routes against the real tenant.
 * Each test asserts the route answers with its documented shape or with a Verify error
 * that explains why (e.g. a missing entitlement or subscription). Nothing is changed.
 */
import { expect, test } from "./fixtures";

/** 2xx, or a Verify/Studio error with a messageId (e.g. 403 missing entitlement). */
function okOrExplained(r: { status: number; json: Record<string, unknown> }) {
  if (r.status < 300) return;
  expect(r.json.messageId, `HTTP ${r.status} without messageId: ${JSON.stringify(r.json).slice(0, 300)}`).toBeTruthy();
}

test.describe("Tenant connection", () => {
  test("token and discovery", async ({ live }) => {
    const r = await live.api("POST", "/api/verify/test-connection", { tenantId: live.tenant.id });
    expect(r.json.ok, JSON.stringify(r.json.error ?? {})).toBe(true);
    const d = await live.api("GET", live.q("/api/verify/discovery"));
    expect(d.status).toBe(200);
    expect((d.json.discovery as Record<string, unknown>).issuer).toBeTruthy();
  });
});

test.describe("Applications & API clients", () => {
  test("list applications", async ({ live }) => {
    const r = await live.api("GET", live.q("/api/verify/applications"));
    expect(r.status).toBe(200);
    expect(Array.isArray(r.json.applications)).toBe(true);
  });

  test("list API clients", async ({ live }) => {
    const r = await live.api("GET", live.q("/api/verify/apiclients"));
    expect(r.status).toBe(200);
    expect(Array.isArray(r.json.apiClients)).toBe(true);
  });

  test("directory attributes", async ({ live }) => {
    const r = await live.api("GET", live.q("/api/verify/attributes"));
    expect(r.status).toBe(200);
    expect((r.json.attributes as unknown[]).length).toBeGreaterThan(0);
  });
});

test.describe("Directory & helpdesk", () => {
  test("users, groups, one user, factors", async ({ live }) => {
    const users = await live.api("GET", live.q("/api/verify/directory/users?count=5"));
    expect(users.status).toBe(200);
    const groups = await live.api("GET", live.q("/api/verify/directory/users?resource=groups&count=5"));
    okOrExplained(groups);
    const first = (users.json.users as { id?: string }[] | undefined)?.[0];
    if (first?.id) {
      okOrExplained(await live.api("GET", live.q(`/api/verify/directory/users/${encodeURIComponent(first.id)}`)));
      okOrExplained(await live.api("GET", live.q(`/api/verify/mfa/factors?userId=${encodeURIComponent(first.id)}`)));
    }
    okOrExplained(await live.api("GET", live.q("/api/verify/mfa/audit")));
  });
});

test.describe("Security posture", () => {
  test("posture scan", async ({ live }) => {
    const r = await live.api("GET", live.q("/api/verify/posture/scan"));
    expect(r.status).toBe(200);
    const report = (r.json.report ?? r.json) as { score?: number };
    expect(typeof report.score).toBe("number");
  });
});

test.describe("Access policies", () => {
  test("list and normalise policies", async ({ live }) => {
    const r = await live.api("GET", live.q("/api/verify/access-policies"));
    expect(r.status).toBe(200);
    expect(Array.isArray(r.json.policies)).toBe(true);
  });
});

test.describe("Identity sources", () => {
  test("sources and sign-in view (secrets stay on the server)", async ({ live }) => {
    const r = await live.api("GET", live.q("/api/verify/identity-sources"));
    expect(r.status).toBe(200);
    for (const s of r.json.sources as { secrets?: { masked?: boolean }[] }[]) {
      for (const sec of s.secrets ?? []) expect(Object.keys(sec)).not.toContain("value");
    }
  });
});

test.describe("Lifecycle, privacy, events", () => {
  test("lifecycle", async ({ live }) => okOrExplained(await live.api("GET", live.q("/api/verify/lifecycle"))));
  test("privacy", async ({ live }) => okOrExplained(await live.api("GET", live.q("/api/verify/privacy"))));
  test("events explorer", async ({ live }) => {
    const r = await live.api("GET", live.q("/api/verify/events/explore"));
    okOrExplained(r);
    if (r.status === 200) expect(Array.isArray(r.json.events)).toBe(true);
  });
});

test.describe("Branding, flows, attribute functions", () => {
  test("themes and the default theme package", async ({ live }) => {
    const r = await live.api("GET", live.q("/api/verify/themes"));
    expect(r.status).toBe(200);
    okOrExplained(await live.api("GET", live.q("/api/verify/themes/audit?themeId=default")));
  });
  test("flows (may be unsubscribed)", async ({ live }) => okOrExplained(await live.api("GET", live.q("/api/verify/flows"))));
  test("attribute function context and a pure preview", async ({ live }) => {
    okOrExplained(await live.api("GET", live.q("/api/verify/attribute-functions/context")));
    const p = await live.api("POST", live.q("/api/verify/attribute-functions/preview"), { tenantId: live.tenant.id, expression: 'statics.someString.toUpperCase()', user: {} });
    okOrExplained(p);
  });
});

test.describe("Modern auth & sync", () => {
  test("protocol capabilities and FAPI readiness", async ({ live }) => {
    const c = await live.api("GET", live.q("/api/verify/protocol-lab/capabilities"));
    expect(c.status).toBe(200);
    okOrExplained(await live.api("GET", live.q("/api/verify/protocol-lab/readiness")));
  });
  test("sync snapshot (read-only capture)", async ({ live }) => okOrExplained(await live.api("GET", live.q("/api/verify/sync/snapshot"))));
});

test.describe("Learning on a live tenant", () => {
  test("read-only mission: preflight, start, grade from a real profile view, finish", async ({ live }) => {
    const L = (body: Record<string, unknown>) =>
      live.api("POST", "/api/learning", { mode: "live", itemId: "m-explore-directory", tenantId: live.tenant.id, ...body });
    const pre = await L({ action: "preflight" });
    expect(pre.status).toBe(200);
    expect(pre.json).toMatchObject({ liveReady: true, writes: false, creates: [] });
    const confirm = live.tenant.environment === "Prod" ? live.tenant.label : undefined;
    expect((await L({ action: "start", confirm })).status).toBe(200);
    expect((await L({ action: "check" })).json.passed).toBe(false);
    const users = await live.api("GET", live.q("/api/verify/directory/users?count=1"));
    const first = (users.json.users as { id?: string }[] | undefined)?.[0];
    test.skip(!first?.id, "The tenant has no users to open.");
    expect((await live.api("GET", live.q(`/api/verify/directory/users/${encodeURIComponent(first!.id!)}`))).status).toBe(200);
    expect((await L({ action: "check" })).json.passed).toBe(true);
    expect((await L({ action: "finish", remove: [] })).json).toMatchObject({ ok: true, removed: [] });
  });

  test("tour missions pass after loading each module from the tenant", async ({ live }) => {
    const tours: [string, string][] = [
      ["m-policy-simulator", "/api/verify/access-policies"],
      ["m-theme-anatomy", "/api/verify/themes"],
      ["m-two-endpoints", "/api/verify/protocol-lab/readiness"],
      ["m-signin-map", "/api/verify/identity-sources"],
      ["m-leaver-map", "/api/verify/lifecycle"],
      ["m-dua-trace", "/api/verify/privacy"],
    ];
    const confirm = live.tenant.environment === "Prod" ? live.tenant.label : undefined;
    for (const [itemId, route] of tours) {
      const L = (body: Record<string, unknown>) => live.api("POST", "/api/learning", { mode: "live", itemId, tenantId: live.tenant.id, ...body });
      expect((await L({ action: "start", confirm })).status, itemId).toBe(200);
      const read = await live.api("GET", live.q(route));
      test.skip(read.status >= 300, `${route} returned ${read.status} on this tenant.`);
      expect((await L({ action: "check" })).json.passed, itemId).toBe(true);
      expect((await L({ action: "finish", remove: [] })).json.ok).toBe(true);
    }
  });

  test("items without a live version say so", async ({ live }) => {
    const r = await live.api("POST", "/api/learning", { mode: "live", action: "preflight", itemId: "lab-marketing-consent", tenantId: live.tenant.id });
    expect(r.json.liveReady).toBe(false);
  });
});
