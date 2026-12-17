/**
 * Verify Studio snapshot file (GitOps). One JSON file per environment that can
 * be committed to git: deterministic key order, resources keyed by name, and
 * no tenant-specific ids, client secrets or timestamps inside resources.
 */
import { z } from "zod";

export const SNAPSHOT_FORMAT = "verify-studio.snapshot";
export const SNAPSHOT_SCHEMA_VERSION = 2;

export type SyncKind = "applications" | "apiClients" | "accessPolicies" | "attributes";
export const SYNC_KINDS: SyncKind[] = ["applications", "apiClients", "accessPolicies", "attributes"];

/** Kinds Verify Studio can write. The others are compared and reported only. */
export const APPLY_KINDS: SyncKind[] = ["applications", "apiClients"];

export type Json = Record<string, unknown>;

export interface SnapshotApp {
  protocol: "oidc" | "saml" | "other";
  /** Documented ApplicationRequestBean fields (docs: createapplication / updateapplication). */
  request: Json;
}

export interface SnapshotApiClient {
  enabled: boolean;
  description: string;
  entitlements: string[];
  ipFilterOp: "allow" | "deny" | null;
  ipFilters: string[];
}

export interface SnapshotPolicy {
  description: string;
  predefined: boolean;
}

export interface SnapshotAttribute {
  scimName: string;
  dataType: string;
}

export interface KindStatus {
  ok: boolean;
  count: number;
  warning?: string;
}

export interface VerifySnapshot {
  format: typeof SNAPSHOT_FORMAT;
  schemaVersion: typeof SNAPSHOT_SCHEMA_VERSION;
  meta: { capturedAt: string; label: string; environment: string; tenantUrl: string };
  status: Record<SyncKind, KindStatus>;
  applications: Record<string, SnapshotApp>;
  apiClients: Record<string, SnapshotApiClient>;
  accessPolicies: Record<string, SnapshotPolicy>;
  attributes: Record<string, SnapshotAttribute>;
}

const status = z.object({ ok: z.boolean(), count: z.number(), warning: z.string().optional() });

/** Validates a snapshot file someone uploaded. Unknown top-level keys are rejected. */
export const snapshotSchema = z
  .object({
    format: z.literal(SNAPSHOT_FORMAT),
    schemaVersion: z.literal(SNAPSHOT_SCHEMA_VERSION),
    meta: z.object({ capturedAt: z.string(), label: z.string().max(200), environment: z.string().max(40), tenantUrl: z.string().max(300) }),
    status: z.object({ applications: status, apiClients: status, accessPolicies: status, attributes: status }),
    applications: z.record(z.string().max(200), z.object({ protocol: z.enum(["oidc", "saml", "other"]), request: z.record(z.string(), z.unknown()) })),
    apiClients: z.record(
      z.string().max(200),
      z.object({
        enabled: z.boolean(),
        description: z.string(),
        entitlements: z.array(z.string()),
        ipFilterOp: z.enum(["allow", "deny"]).nullable(),
        ipFilters: z.array(z.string()),
      })
    ),
    accessPolicies: z.record(z.string(), z.object({ description: z.string(), predefined: z.boolean() })),
    attributes: z.record(z.string(), z.object({ scimName: z.string(), dataType: z.string() })),
  })
  .strict();

export function parseSnapshot(raw: unknown): { snapshot?: VerifySnapshot; error?: string } {
  const r = snapshotSchema.safeParse(raw);
  if (r.success) return { snapshot: r.data as VerifySnapshot };
  const i = r.error.issues[0];
  return { error: `${i.path.join(".") || "(file)"}: ${i.message}` };
}
