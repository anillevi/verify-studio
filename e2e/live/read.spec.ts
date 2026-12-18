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
