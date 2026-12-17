/**
 * Semantic diff between two snapshots, and the promotion plan built from it.
 * Resources match by name (ids differ per tenant). Values are compared after
 * canonicalisation, so key order and list order never show up as changes.
 */
import { applyMappings, canonicalize, type EnvMapping } from "@/lib/sync/canonical";
import { APPLY_KINDS, SYNC_KINDS, type Json, type SyncKind, type VerifySnapshot } from "@/lib/sync/types";

export type ChangeStatus = "added" | "removed" | "changed";

export interface FieldChange {
  /** Dotted path inside the resource, e.g. providers.oidc.properties.redirectUris */
  path: string;
  from: unknown;
  to: unknown;
  /** Why this change weakens or strengthens security, when it does. */
  security?: { direction: "weaker" | "stronger"; note: string };
}

export interface ResourceChange {
  kind: SyncKind;
  name: string;
  /** Relative to the target: added = only in source, removed = only in target. */
  status: ChangeStatus;
  fields: FieldChange[];
  weakensSecurity: boolean;
}

export interface SnapshotDiff {
  source: string;
  target: string;
  changes: ResourceChange[];
  identical: Record<SyncKind, number>;
  /** Kinds one side couldn't read: not compared, so they aren't "identical". */
  notCompared: SyncKind[];
}

const isObj = (v: unknown): v is Json => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(canonicalize(a)) === JSON.stringify(canonicalize(b));

function fieldChanges(a: unknown, b: unknown, path = ""): FieldChange[] {
  if (same(a, b)) return [];
  if (isObj(a) && isObj(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    return keys.flatMap((k) => fieldChanges(a[k], b[k], path ? `${path}.${k}` : k));
  }
  return [{ path, from: b, to: a }];
}

const truthy = (v: unknown) => v === true || v === "true";
const asList = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

/** Security reading of a field change (target value → source value). */
export function securityOf(kind: SyncKind, f: FieldChange): FieldChange["security"] {
  const leaf = f.path.split(".").pop() ?? "";
  if (kind === "applications") {
    if (leaf === "ropc" || leaf === "implicit") {
      if (truthy(f.to) && !truthy(f.from)) return { direction: "weaker", note: `Turns on the ${leaf} grant (RFC 9700 retires it).` };
      if (!truthy(f.to) && truthy(f.from)) return { direction: "stronger", note: `Turns off the ${leaf} grant.` };
    }
    if (leaf === "requirePkceVerification") {
      return truthy(f.to) ? { direction: "stronger", note: "Requires PKCE." } : { direction: "weaker", note: "Stops requiring PKCE." };
    }
    if (leaf === "redirectUris") {
      const added = asList(f.to).filter((u) => !asList(f.from).includes(u));
      const risky = added.filter((u) => u.includes("*") || /^http:\/\/(?!localhost|127\.0\.0\.1|\[::1\])/i.test(u) || /localhost|127\.0\.0\.1/i.test(u));
      if (risky.length) return { direction: "weaker", note: `Adds redirect URIs a production app shouldn't accept: ${risky.join(", ")}` };
    }
    if (leaf === "signAuthnResponse" && !truthy(f.to) && truthy(f.from)) return { direction: "weaker", note: "Stops signing the SAML response." };
  }
  if (kind === "apiClients") {
    if (leaf === "entitlements") {
      const added = asList(f.to).filter((e) => !asList(f.from).includes(e));
      if (added.length) return { direction: "weaker", note: `Grants more access: ${added.join(", ")}` };
      return { direction: "stronger", note: "Removes entitlements." };
    }
    if (leaf === "ipFilterOp" && f.to !== "allow" && f.from === "allow") return { direction: "weaker", note: "Removes the IP allow list." };
    if (leaf === "enabled" && f.to === true && f.from === false) return { direction: "weaker", note: "Enables a disabled client." };
  }
  return undefined;
}

export function diffSnapshots(source: VerifySnapshot, target: VerifySnapshot, maps: EnvMapping[] = []): SnapshotDiff {
  const changes: ResourceChange[] = [];
  const identical = Object.fromEntries(SYNC_KINDS.map((k) => [k, 0])) as Record<SyncKind, number>;
  const notCompared = SYNC_KINDS.filter((k) => !source.status[k].ok || !target.status[k].ok);
  for (const kind of SYNC_KINDS) {
    if (notCompared.includes(kind)) continue;
    const a = applyMappings(source[kind] as Record<string, unknown>, maps);
    const b = target[kind] as Record<string, unknown>;
    for (const name of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      if (!(name in b)) {
        changes.push({ kind, name, status: "added", fields: [], weakensSecurity: false });
        continue;
      }
      if (!(name in a)) {
        changes.push({ kind, name, status: "removed", fields: [], weakensSecurity: false });
        continue;
      }
      const fields = fieldChanges(a[name], b[name])
        .map((f) => ({ ...f, path: f.path.replace(/^request\./, "") }))
        .map((f) => ({ ...f, security: securityOf(kind, f) }));
      if (!fields.length) identical[kind] += 1;
      else changes.push({ kind, name, status: "changed", fields, weakensSecurity: fields.some((f) => f.security?.direction === "weaker") });
    }
  }
  return { source: source.meta.label, target: target.meta.label, changes, identical, notCompared };
}

/** One step of a promotion plan. Nothing here is sent until it is applied. */
export interface PlanStep {
  id: string;
  kind: SyncKind;
  name: string;
  action: "create" | "update" | "skip";
  /** Documented call, e.g. "PUT /v1.0/applications/{applicationId}". */
  call?: string;
  /** For skip: why Verify Studio won't do it. */
  reason?: string;
  weakensSecurity: boolean;
  fields: FieldChange[];
}

export interface PromotionPlan {
  source: string;
  target: string;
  steps: PlanStep[];
  /** Hash of the target's config the plan was built against; apply refuses if it changed. */
  targetFingerprint: string;
}

const CALLS: Partial<Record<SyncKind, { create: string; update: string }>> = {
  applications: { create: "POST /v1.0/applications", update: "PUT /v1.0/applications/{applicationId}" },
  apiClients: { create: "POST /v1.0/apiclients", update: "PUT /v1.0/apiclients/{clientId}" },
};

export function buildPlan(diff: SnapshotDiff, targetFingerprint: string): PromotionPlan {
  const steps: PlanStep[] = diff.changes.map((c) => {
    const base = { id: `${c.kind}:${c.name}`, kind: c.kind, name: c.name, weakensSecurity: c.weakensSecurity, fields: c.fields };
    if (c.status === "removed") {
      return { ...base, action: "skip" as const, reason: "Only in the target. Deletes are never planned: remove it in the console if it should go." };
    }
    if (!APPLY_KINDS.includes(c.kind)) {
      return { ...base, action: "skip" as const, reason: "Compared only. Verify Studio doesn't write this kind yet: change it in the console." };
    }
    const call = CALLS[c.kind]!;
    return c.status === "added" ? { ...base, action: "create" as const, call: call.create } : { ...base, action: "update" as const, call: call.update };
  });
  return { source: diff.source, target: diff.target, steps, targetFingerprint };
}

export interface StepResult {
  stepId: string;
  ok: boolean;
  call?: string;
  detail?: string;
  /** A new API client's secret: shown once, never stored. */
  clientSecret?: string;
}
