/**
 * The check engine for both modes.
 *
 *   practice: the existing synchronous checks grade the practice tenant
 *             (checks.ts, unchanged).
 *   live:     async checks grade a real tenant through `ctx.get`, which uses
 *             the same Verify client as the rest of Studio (manifest paths,
 *             Safe Mode, call log), plus the session's seeded ids and evidence.
 *
 * Items opt into live mode by having a `LIVE_ITEMS` entry. Items without one
 * report `liveReady: false` and stay practice-only.
 */
import type { MissionOrLab, CheckDefinition, LearningStep } from "@/lib/learning/content-types";
import type { LearningSession, SeededResource } from "@/lib/server/learning/session";
import type { CheckResult } from "@/lib/server/learning/checks";
import type { VerifyApiId } from "@/lib/verify-api/manifest";

/** A pre-encoded body (multipart uploads) sent as-is with its content type. */
export interface RawBody {
  body: Uint8Array;
  contentType: string;
}

export interface LiveCheckContext {
  tenantId: string;
  session: LearningSession;
  /** GET a Verify API path on the live tenant (SCIM paths get SCIM headers). Throws a VerifyApiErrorPayload on failure. */
  get: <T = unknown>(apiPath: string) => Promise<T>;
}

export type LiveCheckFn = (ctx: LiveCheckContext) => Promise<{ passed: boolean; detail?: string }>;

export interface LiveSeedContext extends LiveCheckContext {
  /** Write call on the live tenant (Safe Mode applies). Returns the parsed body and Location header. */
  send: <T = unknown>(method: "POST" | "PUT" | "PATCH" | "DELETE", apiPath: string, body?: unknown, raw?: RawBody) => Promise<{ data: T; location?: string }>;
  /** Records a created resource on the session before anything else can fail. */
  track: (r: SeededResource) => void;
  /** Unique, recognisable name: vs-learn-<item>-<stamp>[-suffix]. */
  name: (suffix?: string) => string;
}

export interface LiveItem {
  /** Endpoints Start and Check call: preflight turns these into an entitlement check. */
  endpoints: VerifyApiId[];
  /** Plain-language list of what Start creates on the tenant (empty: nothing). */
  creates: string[];
  /** Live check labels, when they differ from the practice ones. */
  checks?: CheckDefinition[];
  /** Live ticket text, when it differs. */
  ticket?: string;
  /** Live steps, when the practice ones name practice-tenant data. */
  steps?: LearningStep[];
  seed?: (ctx: LiveSeedContext) => Promise<void>;
  /**
   * Runs at Start (read-only): records which resources already exist, so checks
   * can grade what the learner creates. Stored on session.baseline.
   */
  baseline?: (ctx: LiveCheckContext) => Promise<Record<string, string[]>>;
  /**
   * Runs after each check (read-only): resources the learner created during the
   * run that Finish should offer to delete. Returned resources are added to
   * session.seeded (once each).
   */
  adopt?: (ctx: LiveCheckContext) => Promise<SeededResource[]>;
  liveChecks: Record<string, LiveCheckFn>;
}

const LIVE_ITEMS: Record<string, LiveItem> = {};

/** Registers live support for items (called by the live-items modules). */
export function registerLiveItems(items: Record<string, LiveItem>) {
  Object.assign(LIVE_ITEMS, items);
}

export function getLiveItem(itemId: string): LiveItem | undefined {
  return LIVE_ITEMS[itemId];
}

export function liveReadyItemIds(): string[] {
  return Object.keys(LIVE_ITEMS);
}

/** The checks the learner sees in live mode. */
export function liveCheckDefinitions(item: MissionOrLab): CheckDefinition[] {
  return LIVE_ITEMS[item.id]?.checks ?? item.checks;
}

export async function runLiveChecks(item: MissionOrLab, ctx: LiveCheckContext): Promise<CheckResult[]> {
  const live = LIVE_ITEMS[item.id];
  const defs = liveCheckDefinitions(item);
  return Promise.all(
    defs.map(async (c): Promise<CheckResult> => {
      const fn = live?.liveChecks[c.id];
      if (!fn) return { id: c.id, label: c.label, passed: false, detail: "This check has no live version yet." };
      try {
        return { id: c.id, label: c.label, ...(await fn(ctx)) };
      } catch (e) {
        const err = e as { status?: number; messageId?: string; messageDescription?: string };
        const why = err.messageId ? `${err.messageId}: ${err.messageDescription ?? ""}`.trim() : (e as Error).message;
        return { id: c.id, label: c.label, passed: false, detail: `Couldn't read the tenant (${err.status ?? "error"}). ${why}` };
      }
    })
  );
}
