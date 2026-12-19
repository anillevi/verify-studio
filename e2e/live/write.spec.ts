/**
 * Live tenant, write paths (owner's choice: "full"). Two kinds of test:
 *
 * 1. Create → read back → update → delete, on resources the suite creates itself and
 *    names with RUN_ID (an OIDC app, an API client).
 * 2. Edit existing configuration and restore it: the original is read first, the
 *    change is made through the same route the UI uses, read back, and the original is
 *    written back in `finally`, so a failed assertion still restores it. Each restore is
 *    then verified.
 *
 * The tenant must be unlocked for writes (Safe Mode). The suite refuses to run if it is
 * read-only rather than unlocking it itself.
 */
import fs from "node:fs";
import path from "node:path";
import { expect, ORIGIN, RUN_ID, test } from "./fixtures";

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  const want = process.env.VS_LIVE_TENANT ?? "";
  const tenants = (await (await request.get("/api/tenants", { headers: { Origin: ORIGIN } })).json()).tenants as { id: string; label: string }[];
  const t = tenants.find((x) => x.label.toLowerCase() === want.toLowerCase() || x.id.startsWith(want));
  const s = await (await request.get(`/api/safe-mode?tenantId=${t?.id}`, { headers: { Origin: ORIGIN } })).json();
  test.skip(s.readOnly !== false, "The tenant is read-only. Unlock writes (top bar) to run the write tests.");
});

const appFixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures-oidc-app.json"), "utf8")) as Record<string, unknown>;

test.describe("Applications: create, edit, delete", () => {
  test("OIDC app lifecycle", async ({ live }) => {
    const payload = { ...appFixture, name: `${RUN_ID}-app` };
    const created = await live.api("POST", "/api/verify/applications", { tenantId: live.tenant.id, payload });
    expect(created.status, JSON.stringify(created.json).slice(0, 400)).toBeLessThan(300);
    const app = (created.json.application ?? created.json) as { id?: string; _links?: { self?: { href?: string } } };
    const id = app.id ?? String(app._links?.self?.href ?? "").split("/").pop();
    expect(id, "created app id").toBeTruthy();
    try {
      const read = await live.api("GET", live.q(`/api/verify/applications/${id}`));
      expect(read.status).toBe(200);
      const edit = await live.api("POST", `/api/verify/applications/${id}/edit`, {
        tenantId: live.tenant.id,
        edit: { kind: "redirectUris", redirectUris: ["https://localhost:3000/callback", "https://localhost:3000/silent-renew"] },
      });
      expect(edit.status, JSON.stringify(edit.json).slice(0, 400)).toBeLessThan(300);
      const ents = await live.api("GET", live.q(`/api/verify/applications/${id}/entitlements`));
      expect(ents.status, JSON.stringify(ents.json).slice(0, 300)).toBeLessThan(500);
    } finally {
      const del = await live.api("DELETE", live.q(`/api/verify/applications/${id}`));
      expect(del.status, JSON.stringify(del.json).slice(0, 300)).toBeLessThan(300);
    }
    const gone = await live.api("GET", live.q("/api/verify/applications"));
    expect((gone.json.applications as { name?: string }[]).some((a) => a.name === payload.name)).toBe(false);
  });
});

test.describe("API clients: create, update, delete", () => {
  test("least-privilege client lifecycle", async ({ live }) => {
    const name = `${RUN_ID}-client`;
    const created = await live.api("POST", "/api/verify/apiclients", {
      tenantId: live.tenant.id,
      clientName: name,
      enabled: false,
      entitlements: ["readUsers"],
      description: "Verify Studio live test; deleted at the end of the run.",
    });
    expect(created.status, JSON.stringify(created.json).slice(0, 400)).toBe(201);
    // The secret is returned once to the caller; the suite never keeps it.
    const id = (created.json.apiClient as { id: string }).id;
    try {
      const upd = await live.api("POST", "/api/verify/apiclients", {
        tenantId: live.tenant.id,
        clientId: id,
        clientName: name,
        enabled: false,
        entitlements: ["readAttributes", "readUsers"],
      });
      expect(upd.status, JSON.stringify(upd.json).slice(0, 300)).toBe(200);
      const list = await live.api("GET", live.q("/api/verify/apiclients"));
      const mine = (list.json.apiClients as { id: string; entitlements: string[] }[]).find((c) => c.id === id);
      expect(mine?.entitlements.sort()).toEqual(["readAttributes", "readUsers"]);
    } finally {
      const del = await live.api("DELETE", live.q(`/api/verify/apiclients?clientId=${encodeURIComponent(id)}`));
      expect(del.status, JSON.stringify(del.json).slice(0, 300)).toBe(200);
    }
    const after = await live.api("GET", live.q("/api/verify/apiclients"));
    expect((after.json.apiClients as { id: string }[]).some((c) => c.id === id)).toBe(false);
  });
});

test.describe("Existing configuration: edit and restore", () => {
  test("theme template on the default theme", async ({ live }) => {
    const themeId = "default";
    const tp = "common/page_components/default/page_footer.html";
    const orig = await live.api("GET", live.q(`/api/verify/themes/file?themeId=${themeId}&path=${encodeURIComponent(tp)}`));
    test.skip(orig.status !== 200, `Couldn't read ${tp}: ${JSON.stringify(orig.json).slice(0, 200)}`);
    const original = String(orig.json.text);
    const marker = `<!-- ${RUN_ID} -->`;
    try {
      const put = await live.api("PUT", "/api/verify/themes/file", { tenantId: live.tenant.id, themeId, path: tp, text: `${original}\n${marker}\n` });
      expect(put.status, JSON.stringify(put.json).slice(0, 400)).toBe(200);
      const read = await live.api("GET", live.q(`/api/verify/themes/file?themeId=${themeId}&path=${encodeURIComponent(tp)}`));
      expect(String(read.json.text)).toContain(marker);
    } finally {
      const back = await live.api("PUT", "/api/verify/themes/file", { tenantId: live.tenant.id, themeId, path: tp, text: original });
      expect(back.status, `RESTORE FAILED: ${JSON.stringify(back.json).slice(0, 300)}`).toBe(200);
    }
    const check = await live.api("GET", live.q(`/api/verify/themes/file?themeId=${themeId}&path=${encodeURIComponent(tp)}`));
    expect(String(check.json.text)).toBe(original);
  });

  test("access policies and identity sources refuse live edits by design", async ({ live }) => {
    // These modules are simulate-only on live tenants. The test proves the refusal
    // holds even with writes unlocked, and that nothing reaches the tenant.
    const pol = await live.api("PUT", "/api/verify/access-policies", { tenantId: live.tenant.id, policyId: "1", rules: [] });
    expect(pol.json.messageId).toBe("VS_POLICIES_LIVE_READ_ONLY");
    const ids = await live.api("PUT", "/api/verify/identity-sources", { tenantId: live.tenant.id, sourceId: "x", flags: {} });
    expect(ids.json.messageId).toBe("VS_IDSOURCES_LIVE_READ_ONLY");
    const priv = await live.api("PUT", "/api/verify/privacy", { tenantId: live.tenant.id, action: "order", ruleList: [] });
    expect(priv.json.messageId).toBe("VS_PRIVACY_LIVE_READ_ONLY");
    const lc = await live.api("POST", "/api/verify/lifecycle", { tenantId: live.tenant.id, action: "sync", appId: "x" });
    expect(lc.json.messageId).toBe("VS_LIFECYCLE_LIVE_READ_ONLY");
  });
});

test.describe("Live learning: create-and-grade missions (L2)", () => {
  const L = (live: { api: (m: string, p: string, b?: unknown) => Promise<{ status: number; json: Record<string, unknown> }>; tenant: { id: string } }, itemId: string, body: Record<string, unknown>) =>
    live.api("POST", "/api/learning", { mode: "live", itemId, tenantId: live.tenant.id, ...body });
  const seededIds = async (live: Parameters<typeof L>[0], itemId: string) =>
    (((await L(live, itemId, { action: "preflight" })).json.openSession as { seeded: { id: string }[] } | undefined)?.seeded ?? []).map((r) => r.id);

  test("first OIDC app: grades only the app created after Start, Finish deletes it", async ({ live }) => {
    const item = "m-first-oidc-app";
    expect((await L(live, item, { action: "start" })).status).toBe(200);
    try {
      expect((await L(live, item, { action: "check" })).json.passed).toBe(false);
      const created = await live.api("POST", "/api/verify/applications", { tenantId: live.tenant.id, payload: { ...appFixture, name: `${RUN_ID}-learn-app` } });
      expect(created.status, JSON.stringify(created.json).slice(0, 300)).toBeLessThan(300);
      const check = await L(live, item, { action: "check" });
      expect(check.json.passed, JSON.stringify(check.json.results).slice(0, 600)).toBe(true);
    } finally {
      const fin = await L(live, item, { action: "finish", remove: await seededIds(live, item) });
      expect(fin.json.ok, JSON.stringify(fin.json).slice(0, 300)).toBe(true);
    }
    const apps = await live.api("GET", live.q("/api/verify/applications"));
    expect((apps.json.applications as { name?: string }[]).some((a) => a.name === `${RUN_ID}-learn-app`)).toBe(false);
  });

  test("least-privilege client: read-only and IP-pinned 'Reporting Reader', Finish deletes it", async ({ live }) => {
    const item = "m-least-privilege-client";
    expect((await L(live, item, { action: "start" })).status).toBe(200);
    try {
      const created = await live.api("POST", "/api/verify/apiclients", {
        tenantId: live.tenant.id,
        clientName: "Reporting Reader",
        enabled: false,
        entitlements: ["readUsers"],
        ipFilterOp: "allow",
        ipFilters: ["203.0.113.0/24"],
        description: `${RUN_ID} live learning test; deleted at the end of the run.`,
      });
      expect(created.status, JSON.stringify(created.json).slice(0, 300)).toBe(201);
      const check = await L(live, item, { action: "check" });
      expect(check.json.passed, JSON.stringify(check.json.results).slice(0, 600)).toBe(true);
    } finally {
      const fin = await L(live, item, { action: "finish", remove: await seededIds(live, item) });
      expect(fin.json.ok, JSON.stringify(fin.json).slice(0, 300)).toBe(true);
    }
  });
});
