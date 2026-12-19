/**
 * L2 live items: the learner creates something new on their tenant and the
 * checks grade it (docs/LIVE-LEARNING-PLAN.md §2 Group B).
 *
 * Start records the ids that already exist (baseline). Checks grade only
 * resources created after that, so the tenant's own apps and clients never
 * affect the result. What the learner created is offered for cleanup at
 * Finish (it is "adopted" into the session, never deleted without asking).
 */
import type { LiveCheckContext, LiveCheckFn, LiveItem } from "@/lib/server/learning/live-engine";
import type { SeededResource } from "@/lib/server/learning/session";
import { API_CLIENTS_ALL, toPostureApiClient, toPostureApp } from "@/lib/server/posture-collect";
import { describeEntitlement } from "@/lib/verify-api/entitlements";
import type { PostureApiClient, PostureApp } from "@/lib/posture/types";

type Json = Record<string, unknown>;
const pass = (detail?: string) => ({ passed: true, ...(detail ? { detail } : {}) });
const fail = (detail?: string) => ({ passed: false, ...(detail ? { detail } : {}) });

const APPS_LIST = "/v1.0/applications?limit=100";

function appIds(data: Json): { id: string; raw: Json }[] {
  const list = ((data?._embedded as Json | undefined)?.applications as Json[] | undefined) ?? (data?.applications as Json[] | undefined) ?? [];
  return list
    .map((raw) => {
      const self = String(((raw._links as Json | undefined)?.self as Json | undefined)?.href ?? "");
      const id = String(raw.id ?? raw.applicationId ?? (self.split("/").pop() || ""));
      return { id, raw };
    })
    .filter((x) => x.id);
}

/** Apps created since Start, with provider details (up to 10, newest first). */
async function newApps(ctx: LiveCheckContext): Promise<PostureApp[]> {
  const before = new Set(ctx.session.baseline.applications ?? []);
  const fresh = appIds(await ctx.get<Json>(APPS_LIST)).filter((a) => !before.has(a.id)).slice(-10).reverse();
  return Promise.all(
    fresh.map(async ({ id, raw }, i) => {
      const det = await ctx.get<Json>(`/v1.0/applications/${encodeURIComponent(id)}`).catch(() => ({}) as Json);
      return toPostureApp({ ...raw, ...det, _id: id, id }, i);
    })
  );
}

function redirectOk(a: PostureApp): boolean {
  return (
    a.redirectUris.length > 0 &&
    a.redirectUris.every((u) => {
      try {
        const url = new URL(u);
        const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
        return (url.protocol === "https:" || (url.protocol === "http:" && local)) && !u.includes("*");
      } catch {
        return false;
      }
    })
  );
}

const risky = (a: PostureApp) => a.grantTypes.some((g) => g === "password" || g === "implicit");

/** The learner's best attempt: the new OIDC app passing the most checks. */
async function bestApp(ctx: LiveCheckContext): Promise<PostureApp | undefined> {
  const score = (a: PostureApp) => Number(a.grantTypes.includes("authorization_code")) + Number(a.requirePkce) + Number(redirectOk(a)) + Number(!risky(a));
  return (await newApps(ctx)).filter((a) => a.protocol === "oidc").sort((x, y) => score(y) - score(x))[0];
}

const appCheck =
  (fn: (a: PostureApp) => { passed: boolean; detail?: string }): LiveCheckFn =>
  async (ctx) => {
    const a = await bestApp(ctx);
    return a ? fn(a) : fail("No new OIDC application on your tenant since you started.");
  };

async function clients(ctx: LiveCheckContext): Promise<PostureApiClient[]> {
  const data = await ctx.get<Json>(API_CLIENTS_ALL);
  const list = (Array.isArray(data) ? data : ((data.apiClients as Json[] | undefined) ?? (data.resources as Json[] | undefined) ?? [])) as Json[];
  return list.map(toPostureApiClient);
}

async function reportingReader(ctx: LiveCheckContext): Promise<PostureApiClient | undefined> {
  const before = new Set(ctx.session.baseline.apiClients ?? []);
  return (await clients(ctx)).find((c) => !before.has(c.id) && c.clientName.trim().toLowerCase() === "reporting reader");
}

export const L2_LIVE_ITEMS: Record<string, LiveItem> = {
  "m-first-oidc-app": {
    endpoints: ["applicationsList", "applicationGet", "applicationCreate"],
    creates: [],
    checks: [
      { id: "app-created", label: "A new OIDC application exists on your tenant" },
      { id: "app-auth-code", label: "It uses the Authorization Code grant" },
      { id: "app-pkce", label: "PKCE is required" },
      { id: "app-redirect", label: "It has at least one exact https or localhost redirect URI" },
      { id: "app-no-ropc", label: "The password (ROPC) and implicit grants are off" },
    ],
    baseline: async (ctx) => ({ applications: appIds(await ctx.get<Json>(APPS_LIST)).map((a) => a.id) }),
    adopt: async (ctx): Promise<SeededResource[]> => (await newApps(ctx)).map((a) => ({ kind: "application", id: a.id, name: a.name })),
    liveChecks: {
      "app-created": async (ctx) => {
        const n = (await newApps(ctx)).filter((a) => a.protocol === "oidc").length;
        return n ? pass(`Found ${n} OIDC app(s) you created.`) : fail("No new OIDC application since the mission started. Writes must be unlocked to create one.");
      },
      "app-auth-code": appCheck((a) => ({ passed: a.grantTypes.includes("authorization_code"), detail: `'${a.name}' grants: ${a.grantTypes.join(", ") || "(none)"}` })),
      "app-pkce": appCheck((a) => (a.requirePkce ? pass() : fail(`'${a.name}' does not require PKCE.`))),
      "app-redirect": appCheck((a) => ({ passed: redirectOk(a), detail: `Redirect URIs: ${a.redirectUris.join(", ") || "(none)"}` })),
      "app-no-ropc": appCheck((a) => (risky(a) ? fail(`'${a.name}' still allows ${a.grantTypes.filter((g) => g === "password" || g === "implicit").join(" and ")}.`) : pass())),
    },
  },
  "m-least-privilege-client": {
    endpoints: ["apiClientsList", "apiClientCreate"],
    creates: [],
    checks: [
      { id: "lp-client-created", label: "You created an API client named 'Reporting Reader' on your tenant" },
      { id: "lp-client-read-only", label: "It holds only read entitlements" },
      { id: "lp-client-ip-pinned", label: "It has an IP allow-list" },
    ],
    baseline: async (ctx) => ({ apiClients: (await clients(ctx)).map((c) => c.id) }),
    adopt: async (ctx): Promise<SeededResource[]> => {
      const c = await reportingReader(ctx);
      return c ? [{ kind: "apiClient", id: c.id, name: c.clientName }] : [];
    },
    liveChecks: {
      "lp-client-created": async (ctx) =>
        (await reportingReader(ctx)) ? pass() : fail("No new API client named 'Reporting Reader' since the mission started."),
      "lp-client-read-only": async (ctx) => {
        const c = await reportingReader(ctx);
        if (!c) return fail();
        const writes = c.entitlements.filter((e) => describeEntitlement(e).access !== "read");
        if (!c.entitlements.length) return fail("It has no entitlements at all.");
        return writes.length ? fail(`Write entitlement(s): ${writes.join(", ")}`) : pass(c.entitlements.join(", "));
      },
      "lp-client-ip-pinned": async (ctx) => {
        const c = await reportingReader(ctx);
        return c && c.ipFilters.length && (c.ipFilterOp ?? "allow") === "allow" ? pass(c.ipFilters.join(", ")) : fail(c ? "No IP allow-list." : undefined);
      },
    },
  },
};
