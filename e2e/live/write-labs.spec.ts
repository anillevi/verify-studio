/**
 * Live tenant, learning labs that plant a problem (L3, L4). Each lab: Start plants a
 * `vs-learn-` resource, the check fails, the fix goes through Studio's own routes (the
 * ones the UI uses), the check passes, and Finish deletes everything it planted.
 *
 * Needs the tenant unlocked for writes, like write.spec.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { expect, ORIGIN, test } from "./fixtures";

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  const want = process.env.VS_LIVE_TENANT ?? "";
  const tenants = (await (await request.get("/api/tenants", { headers: { Origin: ORIGIN } })).json()).tenants as { id: string; label: string }[];
  const t = tenants.find((x) => x.label.toLowerCase() === want.toLowerCase() || x.id.startsWith(want));
  const s = await (await request.get(`/api/safe-mode?tenantId=${t?.id}`, { headers: { Origin: ORIGIN } })).json();
  test.skip(s.readOnly !== false, "The tenant is read-only. Unlock writes (top bar) to run the write tests.");
});

test.describe("Live learning: planted-problem labs (L3)", () => {
  type Live = Parameters<Parameters<typeof test>[2]>[0]["live"];
  const L = (live: Live, itemId: string, body: Record<string, unknown>) =>
    live.api("POST", "/api/learning", { mode: "live", itemId, tenantId: live.tenant.id, ...body });
  const seeded = async (live: Live, itemId: string) =>
    (((await L(live, itemId, { action: "preflight" })).json.openSession as { seeded: { id: string; name: string; role?: string }[] } | undefined)?.seeded ?? []);

  /** Start (plant), check fails, fix through Studio's own routes, check passes, Finish deletes everything. */
  async function lab(live: Live, itemId: string, fix: (byRole: Record<string, { id: string; name: string }>) => Promise<void>) {
    const start = await L(live, itemId, { action: "start" });
    expect(start.status, JSON.stringify(start.json).slice(0, 300)).toBe(200);
    try {
      expect((await L(live, itemId, { action: "check" })).json.passed, `${itemId} passes before the fix`).toBe(false);
      const s = await seeded(live, itemId);
      await fix(Object.fromEntries(s.map((r) => [r.role ?? "", r])));
      const check = await L(live, itemId, { action: "check" });
      expect(check.json.passed, `${itemId}: ${JSON.stringify(check.json.results).slice(0, 600)}`).toBe(true);
    } finally {
      const fin = await L(live, itemId, { action: "finish", remove: (await seeded(live, itemId)).map((r) => r.id) });
      expect(fin.json.ok, JSON.stringify(fin.json).slice(0, 300)).toBe(true);
    }
  }
  const edit = async (live: Live, id: string, e: Record<string, unknown>) =>
    expect((await live.api("POST", `/api/verify/applications/${id}/edit`, { tenantId: live.tenant.id, edit: e })).status).toBe(200);
  const client = async (live: Live, r: { id: string; name: string }, entitlements: string[], ip: string) =>
    expect(
      (await live.api("POST", "/api/verify/apiclients", { tenantId: live.tenant.id, clientId: r.id, clientName: r.name, enabled: false, entitlements, ipFilterOp: "allow", ipFilters: [ip] })).status
    ).toBe(200);

  test("application labs: ROPC, redirect mismatch, wrong NameID, FAPI", async ({ live }) => {
    test.setTimeout(180_000);
    await lab(live, "lab-ropc-app", (r) => edit(live, r["ropc-app"].id, { kind: "hardening", changes: { disableRopc: true } }));
    await lab(live, "lab-redirect-mismatch", (r) => edit(live, r.expense.id, { kind: "redirectUris", redirectUris: ["https://expenses.acme.com/auth/callback"] }));
    await lab(live, "lab-wrong-nameid", async (r) => {
      const attrs = (await live.api("GET", live.q("/api/verify/attributes"))).json;
      const list = (Array.isArray(attrs) ? attrs : (attrs.attributes as { id: string; name: string }[])) as { id: string; name: string }[];
      const email = list.find((a) => a.name === "email")!.id;
      await edit(live, r.payroll.id, { kind: "samlNameId", defaultNameIdFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress", subjectAttributeId: email });
    });
    await lab(live, "lab-fapi-payments", (r) =>
      edit(live, r.payments.id, {
        kind: "hardening",
        changes: { disableImplicit: true, disableRopc: true, requirePkce: true, oidcv3: true, requirePushAuthorize: true, dpopBoundAccessTokens: true, clientAuthMethod: "private_key_jwt", accessTokenExpiry: 3600 },
      })
    );
  });

  test("API client labs: missing entitlement, NHI CI client (planted disabled)", async ({ live }) => {
    test.setTimeout(120_000);
    await lab(live, "lab-missing-entitlement", (r) => client(live, r.bot, ["readUsers", "manageUserStandardGroups"], "198.51.100.20/32"));
    await lab(live, "lab-nhi-ci-client", (r) => client(live, r.ci, ["manageAppAccessAdmin"], "10.20.0.0/16"));
  });

  test("directory labs: SCIM filters on seeded users, lost device via audited MFA Rescue", async ({ live }) => {
    test.setTimeout(180_000);
    const run = (f: string) => live.api("GET", live.q(`/api/verify/directory/users?filter=${encodeURIComponent(f)}`));
    await lab(live, "lab-scim-filters", async (r) => {
      expect((await run('userName sw "vs-learn-" and not (emails.value ew "@acme-corp.example")')).status).toBe(200);
      expect((await run('active eq "true" and urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department eq "Enterprise Sales"')).status).toBe(200);
      expect((await run(`memberOf eq "${r.admins.id}"`)).status).toBe(200);
    });
    await lab(live, "lab-lost-device", async (r) => {
      const u = r.marcus;
      const factors = (await live.api("GET", live.q(`/api/verify/mfa/factors?userId=${encodeURIComponent(u.id)}`))).json.factors as { id: string; type: string; label: string }[];
      const lost = factors.find((f) => f.type === "totp" && f.label.startsWith("Lost iPhone"))!;
      const v = { method: "callback", ticket: "INC-1043", deviceConfirmed: true };
      const base = { tenantId: live.tenant.id, action: "delete_factor", userId: u.id, factorId: lost.id, verification: v };
      const pre = await live.api("POST", "/api/verify/mfa/actions", { ...base, phase: "preview" });
      const exec = await live.api("POST", "/api/verify/mfa/actions", { ...base, phase: "execute", confirmationId: pre.json.confirmationId, typedUserName: u.name });
      expect(exec.status, JSON.stringify(exec.json).slice(0, 300)).toBe(200);
    });
  });
});


test.describe("Live learning: attribute and theme labs (L4)", () => {
  type Live = Parameters<Parameters<typeof test>[2]>[0]["live"];
  const L = (live: Live, itemId: string, body: Record<string, unknown>) =>
    live.api("POST", "/api/learning", { mode: "live", itemId, tenantId: live.tenant.id, ...body });
  const planted = async (live: Live, itemId: string, kind: string) =>
    ((((await L(live, itemId, { action: "preflight" })).json.openSession as { seeded: { id: string; kind: string }[] } | undefined)?.seeded ?? []).find((r) => r.kind === kind))!.id;
  async function lab(live: Live, itemId: string, kind: string, fix: (id: string) => Promise<void>) {
    expect((await L(live, itemId, { action: "start" })).status).toBe(200);
    const id = await planted(live, itemId, kind);
    try {
      expect((await L(live, itemId, { action: "check" })).json.passed).toBe(false);
      await fix(id);
      const c = await L(live, itemId, { action: "check" });
      expect(c.json.passed, JSON.stringify(c.json.results).slice(0, 600)).toBe(true);
    } finally {
      expect((await L(live, itemId, { action: "finish", remove: [id] })).json.ok).toBe(true);
    }
  }
  const ENT = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";
  const saveFn = (live: Live, id: string, datatype: string, expression: string) =>
    live.api("POST", "/api/verify/attribute-functions/save", { tenantId: live.tenant.id, id, datatype, expression });

  test("attribute-function labs: the playground saves only the planted attribute", async ({ live }) => {
    test.setTimeout(120_000);
    await lab(live, "lab-attrfn-claim", "attribute", async (id) => {
      expect((await saveFn(live, id, "string", 'hc.GetAsString("https://x.example")')).status, "gate").toBe(422);
      const r = await saveFn(live, id, "string", `user["${ENT}"].department.toUpper().matchAndReplaceAll("[^A-Z]+", "_")`);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
    });
    await lab(live, "lab-attrfn-missing", "attribute", async (id) => {
      const fn = 'has(user.groups) ? user.groups.filter(g, g.displayName.startsWith("APP_")).map(g, g.displayName.substring(4, g.displayName.size()).toLower()) : []';
      expect((await saveFn(live, id, "string[]", fn)).status).toBe(200);
    });
    const attrs = (await live.api("GET", live.q("/api/verify/attribute-functions/context"))).json.attributes as { id: string; name: string }[];
    const other = attrs.find((a) => !a.name.startsWith("vs-learn-"));
    if (other) expect((await saveFn(live, other.id, "string", "user.userName")).status, "tenant's own attribute").toBe(403);
  });

  test("theme labs: fix a file on an unassigned vs-learn theme", async ({ live }) => {
    test.setTimeout(120_000);
    const put = (themeId: string, p: string, text: string) => live.api("PUT", "/api/verify/themes/file", { tenantId: live.tenant.id, themeId, path: p, text });
    const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures-theme-fixes.json"), "utf8")) as Record<string, { path: string; text: string }>;
    for (const itemId of ["lab-theme-contrast", "lab-theme-login"]) {
      await lab(live, itemId, "theme", async (id) => {
        const r = await put(id, fixtures[itemId].path, fixtures[itemId].text);
        expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
      });
    }
  });
});

test.describe("Live learning: tenant-wide safe variants (L5)", () => {
  type Live = Parameters<Parameters<typeof test>[2]>[0]["live"];
  const L = (live: Live, itemId: string, body: Record<string, unknown>) =>
    live.api("POST", "/api/learning", { mode: "live", itemId, tenantId: live.tenant.id, ...body });
  const seeded = async (live: Live, itemId: string) =>
    (((await L(live, itemId, { action: "preflight" })).json.openSession as { seeded: { id: string; kind: string }[] } | undefined)?.seeded ?? []);
  const finish = async (live: Live, itemId: string) =>
    expect((await L(live, itemId, { action: "finish", remove: (await seeded(live, itemId)).map((r) => r.id) })).json.ok).toBe(true);

  test("policy lab: a vs-learn policy no app uses; other live policies stay read-only", async ({ live }) => {
    test.setTimeout(120_000);
    const I = "lab-policy-order";
    expect((await L(live, I, { action: "start" })).status).toBe(200);
    try {
      expect((await L(live, I, { action: "check" })).json.passed).toBe(false);
      const pid = (await seeded(live, I)).find((r) => r.kind === "accessPolicy")!.id;
      type Rule = { id: string; name: string; alwaysRun: boolean; firstFactor: boolean; action: string; authnMethods: string[]; conditions: { type: string; attributes: unknown[]; opCode?: string; values?: string[] }[] };
      const policies = (await live.api("GET", live.q("/api/verify/access-policies"))).json.policies as { id: string; name: string; rules: Rule[] }[];
      const other = policies.find((p) => !p.name.startsWith("vs-learn-"))!;
      expect((await live.api("PUT", "/api/verify/access-policies", { tenantId: live.tenant.id, policyId: other.id, rules: [] })).status).toBe(403);
      const by = Object.fromEntries(policies.find((p) => p.id === pid)!.rules.map((r) => [r.name, r]));
      const rules = ["mfa_admins", "block_contractors_offsite", "allow_employees", "mfa_otherwise"].map((n) => {
        const r = by[n];
        return {
          id: r.id, name: r.name, description: "", alwaysRun: r.alwaysRun, firstFactor: r.firstFactor,
          conditions: r.conditions.map((c) => ({ type: c.type, ...(c.attributes.length ? { attributes: c.attributes } : {}), ...(c.opCode ? { opCode: c.type === "ipAddress" ? "NOMATCH" : c.opCode } : {}), ...(c.values ? { values: c.values } : {}) })),
          result: { action: r.action, serverSideActions: [], authnMethods: r.authnMethods },
        };
      });
      const put = await live.api("PUT", "/api/verify/access-policies", { tenantId: live.tenant.id, policyId: pid, rules });
      expect(put.status).toBe(200);
      const order = ((put.json.policy as { rules: { name: string }[] }).rules ?? []).map((r) => r.name);
      expect(order, "saved order").toEqual(["mfa_admins", "block_contractors_offsite", "allow_employees", "mfa_otherwise"]);
      // Verified live: right after a PUT the policy read can still return the previous revision for a few seconds.
      let c = await L(live, I, { action: "check" });
      for (let i = 0; i < 6 && !c.json.passed; i++) {
        await new Promise((r) => setTimeout(r, 5_000));
        c = await L(live, I, { action: "check" });
      }
      expect(c.json.passed, JSON.stringify(c.json.results).slice(0, 600)).toBe(true);
    } finally {
      await finish(live, I);
    }
  });

  test("events lab: Start makes a real change; the learner finds and names it", async ({ live }) => {
    test.setTimeout(180_000);
    const I = "lab-who-removed-access";
    expect((await L(live, I, { action: "start" })).status).toBe(200);
    try {
      const answer = () => live.api("POST", "/api/verify/events/explore", { tenantId: live.tenant.id, actor: "api-hr-sync", change: "group-removed" });
      expect((await live.api("GET", live.q(`/api/verify/events/explore?types=${encodeURIComponent('"management"')}&hours=1`))).status).toBe(200);
      expect((await answer()).status).toBe(200);
      let passed = false;
      for (let i = 0; i < 10 && !passed; i++) {
        passed = (await L(live, I, { action: "check" })).json.passed === true;
        if (!passed) await new Promise((r) => setTimeout(r, 10_000));
      }
      expect(passed, "the group-modified event arrived and the answer is graded").toBe(true);
    } finally {
      await finish(live, I);
    }
    expect((await live.api("POST", "/api/verify/events/explore", { tenantId: live.tenant.id, actor: "api-hr-sync", change: "group-removed" })).status, "no answers after the run").toBe(403);
  });
});

test.describe("Live learning: reworked helpdesk labs (L6)", () => {
  type Live = Parameters<Parameters<typeof test>[2]>[0]["live"];
  const L = (live: Live, itemId: string, body: Record<string, unknown>) =>
    live.api("POST", "/api/learning", { mode: "live", itemId, tenantId: live.tenant.id, ...body });
  const seeded = async (live: Live, itemId: string) =>
    (((await L(live, itemId, { action: "preflight" })).json.openSession as { seeded: { id: string; kind: string; name: string }[] } | undefined)?.seeded ?? []);
  async function rescue(live: Live, action: string, user: { id: string; name: string }, verification: Record<string, unknown>, factorId?: string) {
    const base = { tenantId: live.tenant.id, action, userId: user.id, ...(factorId ? { factorId } : {}), verification };
    const pre = await live.api("POST", "/api/verify/mfa/actions", { ...base, phase: "preview" });
    const exec = await live.api("POST", "/api/verify/mfa/actions", { ...base, phase: "execute", confirmationId: pre.json.confirmationId, typedUserName: user.name });
    expect(exec.status, JSON.stringify(exec.json).slice(0, 300)).toBe(200);
  }
  async function lab(live: Live, itemId: string, fix: (u: { id: string; name: string }) => Promise<void>) {
    expect((await L(live, itemId, { action: "start" })).status).toBe(200);
    try {
      expect((await L(live, itemId, { action: "check" })).json.passed).toBe(false);
      await fix((await seeded(live, itemId)).find((r) => r.kind === "user")!);
      const c = await L(live, itemId, { action: "check" });
      expect(c.json.passed, JSON.stringify(c.json.results).slice(0, 600)).toBe(true);
    } finally {
      expect((await L(live, itemId, { action: "finish", remove: (await seeded(live, itemId)).map((r) => r.id) })).json.ok).toBe(true);
    }
  }

  test("disabled-account variant of the lockout lab, fixed with MFA Rescue's unlock", async ({ live }) => {
    test.setTimeout(120_000);
    await lab(live, "lab-locked-out", (u) => rescue(live, "unlock_user", u, { method: "video", ticket: "INC-1042", deviceConfirmed: true }));
  });

  test("stolen-device lab: remove the labelled TOTP, keep SMS, audited", async ({ live }) => {
    test.setTimeout(120_000);
    await lab(live, "lab-passkey-stolen", async (u) => {
      const factors = (await live.api("GET", live.q(`/api/verify/mfa/factors?userId=${encodeURIComponent(u.id)}`))).json.factors as { id: string; label: string }[];
      await rescue(live, "delete_factor", u, { method: "callback", ticket: "INC-1187", deviceConfirmed: true }, factors.find((f) => f.label.includes("stolen"))!.id);
    });
  });
});
