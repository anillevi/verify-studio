/**
 * Canonical form: what makes a snapshot stable enough for git and for diffs.
 * - Keys sorted at every level; resources keyed by name.
 * - Lists of plain strings sorted (redirect URIs, entitlements, IP filters are sets).
 * - Tenant-specific values dropped from application bodies (see VOLATILE_APP_KEYS).
 */
import type { Json, SnapshotApiClient, VerifySnapshot } from "@/lib/sync/types";

/**
 * Request-body keys that hold ids from one tenant (owners, identity sources,
 * API access clients, the access policy id). They mean nothing in another
 * tenant, so they aren't promoted (docs: ApplicationRequestBean).
 */
export const VOLATILE_APP_KEYS = ["owners", "identitySources", "apiAccessClients", "authPolicy"] as const;
/** Inside providers.oidc.properties: generated per tenant on save. */
export const VOLATILE_OIDC_PROP_KEYS = ["clientId", "clientSecret"] as const;

export function canonicalize(v: unknown): unknown {
  if (Array.isArray(v)) {
    const items = v.map(canonicalize);
    return items.every((x) => typeof x === "string") ? [...(items as string[])].sort() : items;
  }
  if (v && typeof v === "object") {
    const out: Json = {};
    for (const k of Object.keys(v as Json).sort()) {
      const x = (v as Json)[k];
      if (x !== undefined) out[k] = canonicalize(x);
    }
    return out;
  }
  return v;
}

/** JSON with sorted keys, 2-space indent and a trailing newline: clean git diffs. */
export function stableStringify(v: unknown): string {
  return `${JSON.stringify(canonicalize(v), null, 2)}\n`;
}

export function stripVolatileApp(request: Json): Json {
  const out = structuredClone(request);
  for (const k of VOLATILE_APP_KEYS) delete out[k];
  const props = ((out.providers as Json | undefined)?.oidc as Json | undefined)?.properties as Json | undefined;
  if (props) for (const k of VOLATILE_OIDC_PROP_KEYS) delete props[k];
  return canonicalize(out) as Json;
}

export function canonicalClient(c: SnapshotApiClient): SnapshotApiClient {
  return {
    enabled: c.enabled,
    description: c.description ?? "",
    entitlements: [...new Set(c.entitlements)].sort(),
    ipFilterOp: c.ipFilterOp ?? null,
    ipFilters: c.ipFilterOp ? [...new Set(c.ipFilters)].sort() : [],
  };
}

/** The part of a snapshot that describes configuration (no capture time). */
export function configOf(s: VerifySnapshot): Omit<VerifySnapshot, "meta" | "status"> {
  return {
    format: s.format,
    schemaVersion: s.schemaVersion,
    applications: s.applications,
    apiClients: s.apiClients,
    accessPolicies: s.accessPolicies,
    attributes: s.attributes,
  };
}

/** A string rewrite, for values that differ per environment (hosts in URLs). */
export interface EnvMapping {
  from: string;
  to: string;
}

/** Applies plain substring replacements to every string in a value. */
export function applyMappings<T>(v: T, maps: EnvMapping[]): T {
  const active = maps.filter((m) => m.from);
  if (!active.length) return v;
  const walk = (x: unknown): unknown => {
    if (typeof x === "string") return active.reduce((s, m) => s.split(m.from).join(m.to), x);
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x as Json).map(([k, y]) => [k, walk(y)]));
    return x;
  };
  return canonicalize(walk(v)) as T;
}
