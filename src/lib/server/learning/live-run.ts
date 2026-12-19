/**
 * Live learning runs: preflight, start (seed), check and finish (cleanup)
 * against a real tenant. Route handlers in /api/learning call these.
 *
 * Safety (docs/LIVE-LEARNING-PLAN.md §4):
 *  - Writes need the tenant's server-side unlock (Safe Mode still applies).
 *  - A Prod-tagged tenant needs its label typed on every Start.
 *  - Studio only creates resources named vs-learn-…, records each id on the
 *    session before anything else can fail, and deletes only those ids.
 */
import type { MissionOrLab } from "@/lib/learning/content-types";
import type { CheckResult } from "@/lib/server/learning/checks";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { getSafeModeStatus } from "@/lib/server/safe-mode";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { VERIFY_API } from "@/lib/verify-api/manifest";
import { permissionGaps } from "@/lib/verify-api/entitlements";
import { getLiveItem, liveCheckDefinitions, runLiveChecks, type LiveCheckContext, type LiveSeedContext, type RawBody } from "@/lib/server/learning/live-engine";
import {
  endSession,
  getOpenSession,
  getSession,
  startSession,
  updateSession,
  type LearningSession,
  type SeededResource,
} from "@/lib/server/learning/session";
import { SCIM_HEADERS, isScimPath, teardownResource } from "@/lib/server/learning/live-teardown";
import "@/lib/server/learning/live-items";

export interface LivePreflight {
  itemId: string;
  liveReady: boolean;
  /** Why the item can't run live (liveReady false). */
  reason?: string;
  tenantLabel: string;
  environment: string;
  /** True when the tenant is tagged Prod: Start needs the label typed. */
  needsTypedConfirm: boolean;
  /** True when Start writes to the tenant. */
  writes: boolean;
  writable: boolean;
  creates: string[];
  entitlements: { endpoint: string; method: string; path: string; ok: boolean; anyOf: string[] }[];
  /** Entitlements could not be read (for example the client lacks readAPIClients). */
  entitlementsUnknown?: string;
  checks: { id: string; label: string }[];
  ticket?: string;
  steps: { text: string; href?: string }[];
  openSession?: { id: string; startedAt: string; seeded: SeededResource[] };
}

export class LiveLearningError extends Error {
  constructor(
    public status: number,
    public messageId: string,
    message: string
  ) {
    super(message);
  }
}

async function clientEntitlements(tenantId: string, clientId: string): Promise<string[]> {
  const path = VERIFY_API.apiClientGet.path.replace("{clientId}", encodeURIComponent(clientId));
  const res = await verifyApiRequest<{ entitlements?: unknown[] }>(tenantId, path);
  return Array.isArray(res.data?.entitlements) ? res.data.entitlements.map(String) : [];
}

async function tenantOrThrow(tenantId: string) {
  const t = await getTenantWithSecret(tenantId);
  if (!t) throw new LiveLearningError(404, "TENANT_NOT_FOUND", "Saved tenant profile could not be found.");
  return t;
}

export async function livePreflight(item: MissionOrLab, tenantId: string): Promise<LivePreflight> {
  const t = await tenantOrThrow(tenantId);
  const live = getLiveItem(item.id);
  const open = getOpenSession(item.id, tenantId);
  const base: LivePreflight = {
    itemId: item.id,
    liveReady: Boolean(live),
    tenantLabel: t.label,
    environment: t.environment,
    needsTypedConfirm: t.environment === "Prod",
    writes: Boolean(live?.seed),
    writable: !getSafeModeStatus(tenantId).readOnly,
    creates: live?.creates ?? [],
    entitlements: [],
    checks: liveCheckDefinitions(item),
    ticket: live?.ticket ?? item.ticket,
    steps: live?.steps ?? item.steps,
    openSession: open ? { id: open.id, startedAt: open.startedAt, seeded: open.seeded } : undefined,
  };
  if (!live) return { ...base, reason: "This item doesn't have a live version yet. It runs on the practice tenant." };
  try {
    const held = await clientEntitlements(tenantId, t.clientId);
    base.entitlements = permissionGaps(live.endpoints, held).map((g) => ({
      endpoint: g.endpoint,
      method: g.method,
      path: g.path,
      ok: g.ok,
      anyOf: g.anyOf,
    }));
  } catch (e) {
    const err = e as { status?: number; messageId?: string };
    base.entitlementsUnknown = `Couldn't read this client's entitlements (${err.status ?? "error"}${err.messageId ? ` ${err.messageId}` : ""}). Checks will report any missing permission when they run.`;
  }
  return base;
}

function checkContext(tenantId: string, session: LearningSession): LiveCheckContext {
  return {
    tenantId,
    session,
    get: async <T,>(apiPath: string) =>
      (await verifyApiRequest<T>(tenantId, apiPath, isScimPath(apiPath) ? { headers: { Accept: SCIM_HEADERS.Accept } } : undefined)).data,
  };
}

function seedContext(tenantId: string, session: LearningSession): LiveSeedContext {
  const stamp = session.startedAt.replace(/\D/g, "").slice(2, 14);
  return {
    ...checkContext(tenantId, session),
    send: async <T,>(method: "POST" | "PUT" | "PATCH" | "DELETE", apiPath: string, body?: unknown, raw?: RawBody) => {
      const res = await verifyApiRequest<T>(
        tenantId,
        apiPath,
        raw
          ? { method, body: Buffer.from(raw.body), headers: { "Content-Type": raw.contentType } }
          : {
              method,
              ...(isScimPath(apiPath) ? { headers: SCIM_HEADERS } : {}),
              ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            }
      );
      return { data: res.data, location: res.headers.get("location") ?? undefined };
    },
    track: (r) => {
      updateSession(session.id, (s) => {
        s.seeded.push(r);
      });
    },
    name: (suffix) => `vs-learn-${session.itemId.replace(/^(lab|m)-/, "")}-${stamp}${suffix ? `-${suffix}` : ""}`,
  };
}

export async function liveStart(item: MissionOrLab, tenantId: string, typedConfirm?: string) {
  const t = await tenantOrThrow(tenantId);
  const live = getLiveItem(item.id);
  if (!live) throw new LiveLearningError(409, "VS_LEARN_NOT_LIVE_READY", "This item doesn't have a live version yet.");
  if (t.environment === "Prod" && (typedConfirm ?? "").trim() !== t.label) {
    throw new LiveLearningError(
      428,
      "VS_LEARN_PROD_CONFIRM",
      `This tenant is tagged Prod. Type its name ("${t.label}") to start a live run on it.`
    );
  }
  if (live.seed && getSafeModeStatus(tenantId).readOnly) {
    throw new LiveLearningError(
      423,
      "VS_LEARN_WRITES_LOCKED",
      "This lab creates resources on the tenant, and the tenant is read-only. Unlock writes in the top bar, then start again."
    );
  }
  const session = startSession({ itemId: item.id, tenantId, tenantLabel: t.label });
  if (live.baseline) {
    try {
      const baseline = await live.baseline(checkContext(tenantId, session));
      updateSession(session.id, (s) => void (s.baseline = baseline));
    } catch (e) {
      const err = e as { status?: number; messageId?: string; messageDescription?: string };
      endSession(session.id, []);
      throw new LiveLearningError(err.status ?? 502, err.messageId ?? "VS_LEARN_BASELINE_FAILED", `Couldn't read the tenant to start: ${err.messageDescription ?? (e as Error).message}`);
    }
  }
  if (live.seed) {
    try {
      await live.seed(seedContext(tenantId, session));
    } catch (e) {
      const err = e as { status?: number; messageId?: string; messageDescription?: string };
      const s = getSession(session.id)!;
      throw new LiveLearningError(
        err.status && err.status >= 400 && err.status < 600 ? err.status : 502,
        err.messageId ?? "VS_LEARN_SEED_FAILED",
        `Setting up the lab failed: ${err.messageDescription ?? (e as Error).message}. ${s.seeded.length ? `${s.seeded.length} resource(s) were created before the failure; Finish the run to remove them.` : "Nothing was created."}`
      );
    }
  }
  const s = getSession(session.id)!;
  return { ok: true, itemId: item.id, sessionId: s.id, seeded: s.seeded };
}

export async function liveCheck(item: MissionOrLab, tenantId: string) {
  const session = getOpenSession(item.id, tenantId);
  const defs = liveCheckDefinitions(item);
  if (!session) {
    return {
      itemId: item.id,
      scenarioId: "live",
      scenarioMatches: false,
      passed: false,
      results: defs.map((c): CheckResult => ({ id: c.id, label: c.label, passed: false, detail: "Start the live run first." })),
    };
  }
  const results = await runLiveChecks(item, checkContext(tenantId, session));
  const live = getLiveItem(item.id);
  if (live?.adopt) {
    try {
      const found = await live.adopt(checkContext(tenantId, session));
      updateSession(session.id, (s) => {
        for (const r of found) if (!s.seeded.some((x) => x.kind === r.kind && x.id === r.id)) s.seeded.push({ ...r, learnerCreated: true });
      });
    } catch {
      // Adopting is best effort; the learner can still delete in the Admin Console.
    }
  }
  const passed = results.length > 0 && results.every((r) => r.passed);
  if (passed && !session.passedAt) updateSession(session.id, (s) => void (s.passedAt = new Date().toISOString()));
  const seeded = getSession(session.id)?.seeded ?? session.seeded;
  return { itemId: item.id, scenarioId: "live", scenarioMatches: true, passed, results, tenantLabel: session.tenantLabel, seeded };
}

/**
 * Ends the open run. `remove` lists the ids (from session.seeded) to delete now;
 * everything else is kept and shows under Leftovers.
 */
export async function liveFinish(item: MissionOrLab, tenantId: string, remove: string[]) {
  const session = getOpenSession(item.id, tenantId);
  if (!session) return { ok: true, removed: [], kept: [], failed: [] };
  return cleanupSession(session, remove);
}

export async function cleanupSession(session: LearningSession, remove: string[]) {
  const wanted = new Set(remove);
  if (wanted.size && getSafeModeStatus(session.tenantId).readOnly) {
    throw new LiveLearningError(423, "VS_LEARN_WRITES_LOCKED", "Removing lab resources needs writes unlocked. Unlock in the top bar, or keep them for now.");
  }
  const removed: SeededResource[] = [];
  const failed: { resource: SeededResource; error: string }[] = [];
  const kept: SeededResource[] = [];
  // Delete in reverse creation order (factors before users, members before groups).
  for (const r of [...session.seeded].reverse()) {
    if (!wanted.has(r.id)) {
      kept.unshift(r);
      continue;
    }
    try {
      await teardownResource(session.tenantId, r);
      removed.push(r);
    } catch (e) {
      const err = e as { status?: number; messageId?: string; messageDescription?: string };
      failed.push({ resource: r, error: `${err.status ?? ""} ${err.messageId ?? ""} ${err.messageDescription ?? (e as Error).message}`.trim() });
      kept.unshift(r);
    }
  }
  endSession(session.id, kept);
  return { ok: failed.length === 0, removed, kept, failed };
}
