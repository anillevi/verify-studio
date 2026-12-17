/**
 * Capture a VerifySnapshot from a tenant (live or sandbox). GET only.
 * Each kind is read independently; a kind that can't be read is marked
 * not-ok and is never compared or promoted.
 */
import crypto from "node:crypto";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { recordToRequest } from "@/lib/server/app-edit";
import { API_CLIENTS_ALL } from "@/lib/server/posture-collect";
import { canonicalClient, configOf, stableStringify, stripVolatileApp } from "@/lib/sync/canonical";
import {
  SNAPSHOT_FORMAT,
  SNAPSHOT_SCHEMA_VERSION,
  type Json,
  type KindStatus,
  type SnapshotApiClient,
  type SnapshotApp,
  type SyncKind,
  type VerifySnapshot,
} from "@/lib/sync/types";

const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});

function appId(raw: Json, idx: number): string {
  if (typeof raw.id === "string") return raw.id;
  const href = obj(obj(raw._links).self).href;
  return typeof href === "string" ? href.split("?")[0].split("/").filter(Boolean).pop() ?? `app-${idx}` : `app-${idx}`;
}

export function protocolOf(raw: Json): "oidc" | "saml" | "other" {
  const p = obj(raw.providers);
  const sso = String(obj(p.sso).userOptions ?? "").toLowerCase();
  if (sso.includes("oidc")) return "oidc";
  if (sso.includes("saml")) return "saml";
  return p.oidc ? "oidc" : p.saml ? "saml" : "other";
}

function clientOp(raw: Json): "allow" | "deny" | null {
  const op = raw.ipFilterOp;
  return op === "allow" || op === "deny" ? op : null;
}

/** Names that appear twice can't be matched across tenants; keep the first and warn. */
function byName<T>(items: { name: string; value: T }[]): { map: Record<string, T>; dupes: string[] } {
  const map: Record<string, T> = {};
  const dupes: string[] = [];
  for (const i of items) {
    if (i.name in map) dupes.push(i.name);
    else map[i.name] = i.value;
  }
  return { map, dupes };
}

/** A GET /v1.0/applications/{id} record → the file's application entry. */
export function toSnapshotApp(rec: Json): SnapshotApp {
  return { protocol: protocolOf(rec), request: stripVolatileApp(recordToRequest(rec)) };
}

/** A GET /v1.0/apiclients item → the file's API client entry. */
export function toSnapshotClient(c: Json): SnapshotApiClient {
  return canonicalClient({
    enabled: c.enabled !== false,
    description: typeof c.description === "string" ? c.description : "",
    entitlements: Array.isArray(c.entitlements) ? c.entitlements.map(String) : [],
    ipFilterOp: clientOp(c),
    ipFilters: Array.isArray(c.ipFilters) ? c.ipFilters.map(String) : [],
  });
}

const dupWarning = (d: string[]) => (d.length ? `Duplicate names can't be matched and were skipped after the first: ${[...new Set(d)].join(", ")}` : undefined);

export interface CaptureResult {
  snapshot: VerifySnapshot;
  /** Per-kind application ids and API client ids, so apply can address them. Never written to the file. */
  ids: { applications: Record<string, string>; apiClients: Record<string, string> };
}

export async function captureSnapshot(
  tenantId: string,
  meta: { label: string; environment: string; tenantUrl: string },
  now = new Date()
): Promise<CaptureResult> {
  const status = {} as Record<SyncKind, KindStatus>;
  const ids: CaptureResult["ids"] = { applications: {}, apiClients: {} };
  const fail = (k: SyncKind, e: unknown) => {
    status[k] = { ok: false, count: 0, warning: (e as { messageDescription?: string })?.messageDescription ?? String(e) };
  };

  const apps = (async () => {
    const list = await verifyApiRequest<Json>(tenantId, "/v1.0/applications?limit=100");
    const raw = (obj(list.data._embedded).applications as Json[] | undefined) ?? [];
    // The list view omits provider details, so read each application (docs: getapplication).
    const detailed = await Promise.all(
      raw.slice(0, 100).map(async (r, i) => {
        const id = appId(r, i);
        const d = await verifyApiRequest<Json>(tenantId, `/v1.0/applications/${encodeURIComponent(id)}`);
        return { id, rec: { ...r, ...d.data } };
      })
    );
    const { map, dupes } = byName(
      detailed.map(({ id, rec }) => {
        const name = String(rec.name ?? "Unnamed application");
        ids.applications[name] ??= id;
        return { name, value: toSnapshotApp(rec) };
      })
    );
    status.applications = { ok: true, count: Object.keys(map).length, warning: dupWarning(dupes) ?? (raw.length > 100 ? "Only the first 100 applications were read." : undefined) };
    return map;
  })();

  const clients = (async () => {
    const res = await verifyApiRequest<Json>(tenantId, API_CLIENTS_ALL);
    const raw = (res.data.apiClients as Json[] | undefined) ?? [];
    const { map, dupes } = byName(
      raw.map((c) => {
        const name = String(c.clientName ?? "Unnamed client");
        if (typeof c.id === "string") ids.apiClients[name] ??= c.id;
        return { name, value: toSnapshotClient(c) };
      })
    );
    status.apiClients = { ok: true, count: Object.keys(map).length, warning: dupWarning(dupes) };
    return map;
  })();

  const policies = (async () => {
    const res = await verifyApiRequest<Json>(tenantId, "/v5.0/policyvault/accesspolicy");
    const raw = (res.data.policies as Json[] | undefined) ?? [];
    const { map, dupes } = byName(
      raw.map((p) => ({
        name: String(p.name ?? "Unnamed policy"),
        value: { description: typeof p.description === "string" ? p.description : "", predefined: obj(p.meta).predefined === true },
      }))
    );
    status.accessPolicies = { ok: true, count: Object.keys(map).length, warning: dupWarning(dupes) };
    return map;
  })();

  const attributes = (async () => {
    const res = await verifyApiRequest<unknown>(tenantId, "/v1.0/attributes");
    const raw = (Array.isArray(res.data) ? res.data : ((obj(res.data).attributes as Json[] | undefined) ?? [])) as Json[];
    const { map, dupes } = byName(
      raw.map((a) => ({
        name: String(a.name ?? a.id ?? "attribute"),
        value: {
          scimName: String(obj(a.schemaAttribute).scimName ?? a.scimName ?? ""),
          dataType: String(a.datatype ?? a.dataType ?? "string"),
        },
      }))
    );
    status.attributes = { ok: true, count: Object.keys(map).length, warning: dupWarning(dupes) };
    return map;
  })();

  const [a, c, p, t] = await Promise.allSettled([apps, clients, policies, attributes]);
  const val = <T,>(r: PromiseSettledResult<T>, k: SyncKind): T | Record<string, never> => {
    if (r.status === "fulfilled") return r.value;
    fail(k, r.reason);
    return {};
  };
  const snapshot: VerifySnapshot = {
    format: SNAPSHOT_FORMAT,
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    meta: { capturedAt: now.toISOString(), ...meta },
    applications: val(a, "applications"),
    apiClients: val(c, "apiClients"),
    accessPolicies: val(p, "accessPolicies"),
    attributes: val(t, "attributes"),
    status,
  };
  return { snapshot, ids };
}

/** Hash of a snapshot's configuration (not its capture time). */
export function fingerprint(s: VerifySnapshot): string {
  return crypto.createHash("sha256").update(stableStringify(configOf(s))).digest("hex").slice(0, 16);
}
