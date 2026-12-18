/**
 * Read-only tenant snapshot for the posture engine. Used by the scan route and
 * the MCP tool so both see the same data. Only GETs; works the same on the
 * sandbox (via verifyApiRequest) and a live tenant.
 */
import { verifyApiRequest } from "@/lib/server/verify-client";
import type { PostureApiClient, PostureApp, PostureInput } from "@/lib/posture/types";
import { toFeed, unreadableFeed, type FeedState, type PostureFeeds } from "@/lib/posture/feeds";
import { collectIdentitySources } from "@/lib/server/idsources-collect";
import { collectLifecycle } from "@/lib/server/lifecycle-collect";
import { collectPrivacy } from "@/lib/server/privacy-collect";

/** GET /v1.0/apiclients `pagination` (getapiclients): count, page, limit; max 1000; must be URL-encoded. */
export const API_CLIENTS_ALL = "/v1.0/apiclients?pagination=" + encodeURIComponent("count=1000&page=1&limit=1000");

type Json = Record<string, unknown>;
const truthy = (v: unknown) => v === true || v === "true" || v === 1;
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});

function appId(raw: Json, idx: number): string {
  if (typeof raw._id === "string" && raw._id) return raw._id;
  if (typeof raw.id === "string" && raw.id) return raw.id;
  const href = obj(obj(raw._links).self).href;
  return typeof href === "string" ? href.split("?")[0].split("/").filter(Boolean).pop() ?? `app-${idx}` : `app-${idx}`;
}

/** Map a documented ApplicationRequestBean-shaped record onto the engine's fields. */
export function toPostureApp(raw: Json, idx: number): PostureApp {
  const providers = obj(raw.providers);
  const oidc = providers.oidc ? obj(providers.oidc) : undefined;
  const saml = providers.saml ? obj(providers.saml) : undefined;
  const op = obj(oidc?.properties);
  const sp = obj(saml?.properties);
  const sso = String(obj(providers.sso).userOptions ?? "").toLowerCase();
  const protocol: PostureApp["protocol"] = sso.includes("oidc") || oidc ? "oidc" : sso.includes("saml") || saml ? "saml" : "other";
  const gt = obj(op.grantTypes);
  const grantTypes = [
    truthy(gt.authorizationCode) && "authorization_code",
    truthy(gt.clientCredentials) && "client_credentials",
    truthy(gt.ropc) && "password",
    truthy(gt.deviceFlow) && "device_code",
    truthy(gt.implicit) && "implicit",
    truthy(gt.jwtBearer) && "jwt_bearer",
    truthy(op.generateRefreshToken) && "refresh_token",
  ].filter(Boolean) as string[];
  const expiry = typeof op.accessTokenExpiry === "number" ? op.accessTokenExpiry : typeof obj(oidc?.token).accessTokenExpiry === "number" ? (obj(oidc?.token).accessTokenExpiry as number) : undefined;
  return {
    id: appId(raw, idx),
    name: String(raw.name ?? "Unnamed application"),
    protocol,
    enabled: raw.applicationState === undefined ? true : truthy(raw.applicationState),
    clientId: typeof op.clientId === "string" ? op.clientId : undefined,
    isPublicClient: truthy(op.doNotGenerateClientSecret),
    requirePkce: truthy(oidc?.requirePkceVerification),
    grantTypes,
    redirectUris: Array.isArray(op.redirectUris) ? op.redirectUris.map(String) : [],
    accessTokenExpiry: expiry,
    acsUrl: typeof sp.assertionConsumerServiceUrl === "string" ? sp.assertionConsumerServiceUrl : undefined,
    signAuthnResponse: sp.signAuthnResponse === undefined ? undefined : truthy(sp.signAuthnResponse),
  };
}

export function toPostureApiClient(c: Json, idx: number): PostureApiClient {
  const op = c.ipFilterOp === "allow" || c.ipFilterOp === "deny" ? c.ipFilterOp : null;
  const filters = Array.isArray(c.ipFilters) ? c.ipFilters.map(String) : [];
  return {
    id: String(c.id ?? c.clientId ?? `apic-${idx}`),
    clientName: String(c.clientName ?? `API client ${idx + 1}`),
    description: typeof c.description === "string" ? c.description : undefined,
    enabled: c.enabled === undefined ? true : Boolean(c.enabled),
    entitlements: Array.isArray(c.entitlements) ? c.entitlements.map(String) : [],
    // An allow/deny op with no addresses filters nothing.
    ipFilterOp: filters.length ? op : null,
    ipFilters: filters,
    created: typeof c.created === "string" ? c.created : undefined,
  };
}

export interface CollectedPosture {
  input: Omit<PostureInput, "tenantLabel" | "tenantUrl" | "environment" | "isDemo">;
  headers?: Headers;
}

export async function collectPostureInput(tenantId: string): Promise<CollectedPosture> {
  let headers: Headers | undefined;
  const keep = (h: Headers) => (headers ??= h);

  const appsP = (async () => {
    const res = await verifyApiRequest<Json>(tenantId, "/v1.0/applications?limit=100");
    keep(res.headers);
    const list = (obj(res.data?._embedded).applications as Json[] | undefined) ?? (res.data?.applications as Json[] | undefined) ?? [];
    // The list omits provider settings; fetch details for up to 30 apps.
    const detailed = await Promise.all(
      list.map(async (raw, i) => {
        const id = appId(raw, i);
        if (i >= 30) return raw;
        try {
          const det = await verifyApiRequest<Json>(tenantId, `/v1.0/applications/${encodeURIComponent(id)}`);
          return { ...raw, ...det.data, _id: id };
        } catch {
          return raw;
        }
      })
    );
    return detailed.map(toPostureApp);
  })();

  let clientsTotal = 0;
  const clientsP = (async () => {
    // Verified live: without pagination the list stops at 200. 1000 is the documented maximum.
    const res = await verifyApiRequest<Json>(tenantId, API_CLIENTS_ALL);
    keep(res.headers);
    const list = (res.data?.apiClients as Json[] | undefined) ?? (Array.isArray(res.data) ? (res.data as unknown as Json[]) : []);
    const total = typeof res.data?.total === "number" ? (res.data.total as number) : list.length;
    clientsTotal = Math.max(total, list.length);
    return list.map(toPostureApiClient);
  })();

  const policiesP = (async () => {
    const res = await verifyApiRequest<Json>(tenantId, "/v5.0/policyvault/accesspolicy");
    keep(res.headers);
    const list = (res.data?.policies as Json[] | undefined) ?? [];
    const custom = list.filter((p) => !truthy(obj(p.meta).predefined)).length;
    return { accessible: true, total: list.length, custom };
  })();

  const eventsP = (async () => {
    const to = Date.now();
    const res = await verifyApiRequest<Json>(tenantId, `/v1.0/events?from=${to - 86_400_000}&to=${to}&size=100&sort_order=desc`);
    keep(res.headers);
    const container = obj(obj(res.data?.response).events);
    const list = (Array.isArray(container.events) ? container.events : []) as Json[];
    const failures = list.filter((e) => /fail|deny|error/i.test(String(obj(e.data).result ?? e.result ?? ""))).length;
    return { accessible: true, total: list.length, failures };
  })();

  const feedsP = collectFeeds(tenantId);
  const [apps, clients, policies, events] = await Promise.allSettled([appsP, clientsP, policiesP, eventsP]);
  const feeds = await feedsP;
  return {
    headers,
    input: {
      apps: apps.status === "fulfilled" ? apps.value : [],
      appsAccessible: apps.status === "fulfilled",
      apiClients: clients.status === "fulfilled" ? clients.value : [],
      apiClientsAccessible: clients.status === "fulfilled",
      apiClientsTotal: clientsTotal,
      policies: policies.status === "fulfilled" ? policies.value : { accessible: false, total: 0, custom: 0 },
      events: events.status === "fulfilled" ? events.value : { accessible: false, total: 0, failures: 0 },
      feeds,
    },
  };
}

const why = (e: unknown, need: string) => {
  const s = (e as { status?: number })?.status;
  return `Couldn't be read${s ? ` (${s})` : ""}. Needs ${need}.`;
};

/** The Phase 7 module reviews, read-only. A feed that can't be read skips its rules. */
async function collectFeeds(tenantId: string): Promise<PostureFeeds> {
  const [ids, lc, pv] = await Promise.allSettled([collectIdentitySources(tenantId), collectLifecycle(tenantId), collectPrivacy(tenantId)]);
  const idsources: FeedState =
    ids.status === "fulfilled"
      ? toFeed(ids.value.findings, (f) => f.sourceId, new Map(ids.value.sources.map((s) => [s.id, s.name])))
      : unreadableFeed(why(ids.reason, "readIdentitySources"));
  let lifecycle: FeedState;
  if (lc.status === "fulfilled") {
    const names = new Map<string, string>(lc.value.apps.map((a) => [a.appId, a.name]));
    for (const c of lc.value.campaigns ?? []) names.set(c.id, c.name);
    lifecycle = toFeed(lc.value.findings, (f) => f.appId ?? f.campaignId, names);
  } else lifecycle = unreadableFeed(why(lc.reason, "manageAppAccessAdmin"));
  const privacy: FeedState =
    pv.status === "fulfilled"
      ? toFeed(pv.value.findings, (f) => f.ruleId, new Map(pv.value.rules.map((r) => [r.id, r.name])))
      : unreadableFeed(why(pv.reason, "readPrivacyPolicy"));
  return { idsources, lifecycle, privacy };
}
