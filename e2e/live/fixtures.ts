/**
 * Live-tenant test fixtures.
 *
 * - `live`: the target tenant (from VS_LIVE_TENANT, a saved profile's label, id prefix or
 *   host) and an `api()` helper that calls Verify Studio's own routes with the Origin
 *   the request guard expects.
 * - After every test, the Verify calls the server made during it (GET /api/test/calls,
 *   masked) are attached as "verify-calls" for the HTML report.
 */
import { test as base, expect, type APIRequestContext } from "@playwright/test";

export const ORIGIN = process.env.VS_LIVE_BASE_URL ?? "http://127.0.0.1:10101";

export interface LiveTenant {
  id: string;
  label: string;
  environment: string;
  tenantUrl: string;
}

export interface Live {
  tenant: LiveTenant;
  /** Verify Studio route call: method, path (with ?query), optional JSON body. */
  api: (method: string, path: string, body?: unknown) => Promise<{ status: number; json: Record<string, unknown> }>;
  /** Appends ?tenantId= (or &tenantId=). */
  q: (path: string) => string;
}

async function findTenant(request: APIRequestContext): Promise<LiveTenant> {
  const want = (process.env.VS_LIVE_TENANT ?? "").trim().toLowerCase();
  if (!want) throw new Error("Set VS_LIVE_TENANT to a saved tenant's label, id or host.");
  const res = await request.get("/api/tenants", { headers: { Origin: ORIGIN } });
  const tenants = ((await res.json()).tenants ?? []) as LiveTenant[];
  const hit =
    tenants.find((t) => t.label.toLowerCase() === want) ??
    tenants.find((t) => t.id.toLowerCase().startsWith(want)) ??
    tenants.find((t) => new URL(t.tenantUrl).host.toLowerCase().startsWith(want));
  if (!hit) throw new Error(`No saved tenant matches VS_LIVE_TENANT='${want}'. Add it on the Tenants page first.`);
  return hit;
}

let cached: LiveTenant | undefined;

export const test = base.extend<{ live: Live; callCapture: void }>({
  live: async ({ request }, use) => {
    cached ??= await findTenant(request);
    const tenant = cached;
    const api: Live["api"] = async (method, path, body) => {
      const res = await request.fetch(path, {
        method,
        headers: { Origin: ORIGIN, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        ...(body !== undefined ? { data: JSON.stringify(body) } : {}),
        timeout: 120_000,
      });
      const text = await res.text();
      let json: Record<string, unknown> = {};
      try {
        json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        json = { raw: text.slice(0, 2000) };
      }
      return { status: res.status(), json };
    };
    const q = (path: string) => `${path}${path.includes("?") ? "&" : "?"}tenantId=${encodeURIComponent(tenant.id)}`;
    await use({ tenant, api, q });
  },

  // Auto fixture: snapshot the call log before the test and attach what happened during it.
  callCapture: [
    async ({ request }, use, testInfo) => {
      const before = await request.get("/api/test/calls?since=999999999", { headers: { Origin: ORIGIN } });
      if (before.status() === 404) throw new Error("The call log is off. Start the server with VERIFY_STUDIO_CALL_LOG=1 (npm run test:live does this).");
      const since = Number((await before.json()).last ?? 0);
      await use();
      const res = await request.get(`/api/test/calls?since=${since}`, { headers: { Origin: ORIGIN } });
      const calls = ((await res.json()).calls ?? []) as unknown[];
      await testInfo.attach("verify-calls", { body: JSON.stringify(calls), contentType: "application/json" });
    },
    { auto: true },
  ],
});

export { expect };

/** A unique, recognisable name for anything the suite creates. */
export const RUN_ID = `vs-e2e-${new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "")}`;
