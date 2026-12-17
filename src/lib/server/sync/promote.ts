/**
 * Promotion: plan (dry run) then gated apply, against one target tenant.
 *
 * - plan: re-reads the target, diffs the source snapshot against it, and
 *   stores the plan under a single-use id for 5 minutes.
 * - apply: only steps from that plan; refuses if the target's configuration
 *   changed since the plan (fingerprint), refuses steps that weaken security
 *   unless each one is accepted by name, never deletes, and stops at the
 *   first failure. Every attempt is audited.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { recordToRequest } from "@/lib/server/app-edit";
import { captureSnapshot, fingerprint, type CaptureResult } from "@/lib/server/sync/capture";
import { getSandboxState } from "@/lib/server/sandbox/state";
import { isSandboxTenantId } from "@/lib/server/sandbox/tenant";
import { applyMappings, VOLATILE_APP_KEYS, type EnvMapping } from "@/lib/sync/canonical";
import { buildPlan, diffSnapshots, type PromotionPlan, type SnapshotDiff } from "@/lib/sync/diff";
import { validateApplicationRequest } from "@/lib/verify-api/schemas/application";
import type { Json, SnapshotApiClient, SnapshotApp, VerifySnapshot } from "@/lib/sync/types";

const PLAN_TTL_MS = 5 * 60 * 1000;
const AUDIT_FILE = path.join(process.cwd(), ".verify-workbench", "sync-audit.jsonl");

export interface SyncAuditEntry {
  at: string;
  tenantId: string;
  sandbox: boolean;
  phase: "planned" | "refused" | "applied" | "failed";
  stepId?: string;
  call?: string;
  detail?: string;
}

interface StoredPlan {
  tenantId: string;
  plan: PromotionPlan;
  source: VerifySnapshot;
  mappings: EnvMapping[];
  expires: number;
}

const g = globalThis as unknown as { __vsSyncPlans?: Map<string, StoredPlan>; __vsSyncAudit?: SyncAuditEntry[] };
const plans: Map<string, StoredPlan> = (g.__vsSyncPlans ??= new Map());
const liveAudit: SyncAuditEntry[] = (g.__vsSyncAudit ??= []);

export function recordSyncAudit(e: Omit<SyncAuditEntry, "at" | "sandbox">): void {
  const entry: SyncAuditEntry = { at: new Date().toISOString(), sandbox: isSandboxTenantId(e.tenantId), ...e };
  if (entry.sandbox) {
    getSandboxState().sync.audit.push(entry);
    return;
  }
  liveAudit.push(entry);
  if (liveAudit.length > 500) liveAudit.splice(0, liveAudit.length - 500);
  if (process.env.NODE_ENV === "test") return;
  try {
    fs.mkdirSync(path.dirname(AUDIT_FILE), { recursive: true });
    fs.appendFileSync(AUDIT_FILE, JSON.stringify(entry) + "\n", { mode: 0o600 });
  } catch {
    // Kept in memory; never block on disk errors.
  }
}

export function listSyncAudit(tenantId: string): SyncAuditEntry[] {
  const list = isSandboxTenantId(tenantId) ? getSandboxState().sync.audit : liveAudit.filter((e) => e.tenantId === tenantId);
  return [...list].reverse();
}

export interface PlanResult {
  planId: string;
  plan: PromotionPlan;
  diff: SnapshotDiff;
  target: VerifySnapshot;
}

export async function planPromotion(
  tenantId: string,
  source: VerifySnapshot,
  targetMeta: { label: string; environment: string; tenantUrl: string },
  mappings: EnvMapping[],
  now = Date.now()
): Promise<PlanResult> {
  const { snapshot: target } = await captureSnapshot(tenantId, targetMeta);
  const diff = diffSnapshots(source, target, mappings);
  const plan = buildPlan(diff, fingerprint(target));
  for (const [id, p] of plans) if (p.expires < now) plans.delete(id);
  const planId = crypto.randomUUID();
  plans.set(planId, { tenantId, plan, source, mappings, expires: now + PLAN_TTL_MS });
  recordSyncAudit({ tenantId, phase: "planned", detail: `${plan.steps.filter((s) => s.action !== "skip").length} step(s) from ${source.meta.label}` });
  return { planId, plan, diff, target };
}

export interface ApplyRequest {
  planId: string;
  stepIds: string[];
  /** Steps that weaken security must be listed here as well. */
  acceptWeaker?: string[];
}

import type { StepResult } from "@/lib/sync/diff";
export type { StepResult };

export type ApplyOutcome =
  | { ok: true; results: StepResult[] }
  | { ok: false; status: number; messageId: string; message: string; results?: StepResult[] };

/** PUT replaces the whole application, so keep the target's tenant-specific values. */
function mergeForUpdate(sourceReq: Json, currentRecord: Json): Json {
  const current = recordToRequest(currentRecord);
  const body = structuredClone(sourceReq);
  for (const k of VOLATILE_APP_KEYS) if (current[k] !== undefined) body[k] = current[k];
  return body;
}

async function applyApp(tenantId: string, name: string, app: SnapshotApp, ids: CaptureResult["ids"], action: "create" | "update"): Promise<StepResult> {
  const stepId = `applications:${name}`;
  if (action === "create") {
    const v = validateApplicationRequest(app.request);
    if (!v.ok) return { stepId, ok: false, detail: `Not a valid application body: ${v.issues[0]?.path} ${v.issues[0]?.message}` };
    await verifyApiRequest(tenantId, "/v1.0/applications", { method: "POST", body: JSON.stringify(app.request) });
    return { stepId, ok: true, call: "POST /v1.0/applications" };
  }
  const id = ids.applications[name];
  const p = `/v1.0/applications/${encodeURIComponent(id)}`;
  const current = await verifyApiRequest<Json>(tenantId, p);
  const body = mergeForUpdate(app.request, current.data);
  const v = validateApplicationRequest(body);
  if (!v.ok) return { stepId, ok: false, detail: `Not a valid application body: ${v.issues[0]?.path} ${v.issues[0]?.message}` };
  await verifyApiRequest(tenantId, p, { method: "PUT", body: JSON.stringify(body) });
  return { stepId, ok: true, call: `PUT /v1.0/applications/${id}` };
}

async function applyClient(tenantId: string, name: string, c: SnapshotApiClient, ids: CaptureResult["ids"], action: "create" | "update"): Promise<StepResult> {
  const stepId = `apiClients:${name}`;
  // Documented APIClientConfig fields only (docs: createapiclient / updateapiclient).
  const body = {
    clientName: name,
    enabled: c.enabled,
    description: c.description,
    entitlements: c.entitlements,
    ipFilterOp: c.ipFilterOp,
    ...(c.ipFilterOp ? { ipFilters: c.ipFilters } : {}),
  };
  if (action === "create") {
    const res = await verifyApiRequest<Json>(tenantId, "/v1.0/apiclients", { method: "POST", body: JSON.stringify(body) });
    const secret = typeof res.data?.clientSecret === "string" ? res.data.clientSecret : undefined;
    return { stepId, ok: true, call: "POST /v1.0/apiclients", clientSecret: secret };
  }
  const id = ids.apiClients[name];
  await verifyApiRequest(tenantId, `/v1.0/apiclients/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) });
  return { stepId, ok: true, call: `PUT /v1.0/apiclients/${id}` };
}

export async function applyPromotion(
  tenantId: string,
  targetMeta: { label: string; environment: string; tenantUrl: string },
  req: ApplyRequest,
  now = Date.now()
): Promise<ApplyOutcome> {
  const stored = plans.get(req.planId);
  const refuse = (status: number, messageId: string, message: string): ApplyOutcome => {
    recordSyncAudit({ tenantId, phase: "refused", detail: `${messageId}: ${message}` });
    return { ok: false, status, messageId, message };
  };
  if (!stored || stored.expires < now || stored.tenantId !== tenantId) {
    if (stored && stored.expires < now) plans.delete(req.planId);
    return refuse(409, "VS_SYNC_PLAN_REQUIRED", "Build a plan for this tenant first, then apply it within 5 minutes.");
  }
  const byId = new Map(stored.plan.steps.map((s) => [s.id, s]));
  const chosen = [...new Set(req.stepIds)];
  if (!chosen.length) return refuse(400, "VS_SYNC_NOTHING_SELECTED", "Select at least one step to apply.");
  for (const id of chosen) {
    const step = byId.get(id);
    if (!step || step.action === "skip") return refuse(400, "VS_SYNC_STEP_UNKNOWN", `'${id}' isn't an applicable step in this plan.`);
    if (step.weakensSecurity && !(req.acceptWeaker ?? []).includes(id)) {
      return refuse(400, "VS_SYNC_WEAKER_UNACCEPTED", `'${step.name}' weakens security. Accept that step explicitly, or leave it out.`);
    }
  }
  const fresh = await captureSnapshot(tenantId, targetMeta);
  if (fingerprint(fresh.snapshot) !== stored.plan.targetFingerprint) {
    plans.delete(req.planId);
    return refuse(409, "VS_SYNC_STALE_PLAN", "The target changed after the plan was built. Build a new plan and review it again.");
  }
  plans.delete(req.planId); // single use

  const source = applyMappings(
    { applications: stored.source.applications, apiClients: stored.source.apiClients },
    stored.mappings
  );
  const results: StepResult[] = [];
  for (const step of stored.plan.steps.filter((s) => chosen.includes(s.id))) {
    const action = step.action as "create" | "update";
    try {
      const r =
        step.kind === "applications"
          ? await applyApp(tenantId, step.name, source.applications[step.name], fresh.ids, action)
          : await applyClient(tenantId, step.name, source.apiClients[step.name], fresh.ids, action);
      results.push(r);
      recordSyncAudit({ tenantId, phase: r.ok ? "applied" : "failed", stepId: step.id, call: r.call ?? step.call, detail: r.detail });
      if (!r.ok) return { ok: false, status: 400, messageId: "VS_SYNC_STEP_FAILED", message: r.detail ?? "A step failed.", results };
    } catch (err) {
      const e = err as { status?: number; messageId?: string; messageDescription?: string };
      const detail = `${e.messageId ?? "ERROR"}: ${e.messageDescription ?? String(err)}`;
      results.push({ stepId: step.id, ok: false, call: step.call, detail });
      recordSyncAudit({ tenantId, phase: "failed", stepId: step.id, call: step.call, detail });
      return { ok: false, status: e.status ?? 502, messageId: "VS_SYNC_STEP_FAILED", message: `Stopped at '${step.name}': ${detail}. Later steps weren't run.`, results };
    }
  }
  return { ok: true, results };
}
