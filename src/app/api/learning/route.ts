import { NextResponse } from "next/server";
import { findLearningItem, isPracticeItem } from "@/lib/learning/content";
import { runChecks } from "@/lib/server/learning/checks";
import { loadSandboxScenario } from "@/lib/server/sandbox/state";
import { isSandboxTenantId } from "@/lib/server/sandbox/tenant";
import { LiveLearningError, liveCheck, liveFinish, livePreflight, liveStart } from "@/lib/server/learning/live-run";

export const dynamic = "force-dynamic";

interface LearningBody {
  action?: string;
  itemId?: string;
  /** "practice" (default) or "live". */
  mode?: string;
  tenantId?: string;
  /** Live, Prod-tagged tenants: the tenant label typed by the learner. */
  confirm?: string;
  /** Live finish: seeded resource ids to delete now. */
  remove?: unknown;
}

function fail(status: number, messageId: string, messageDescription: string) {
  return NextResponse.json({ messageId, messageDescription }, { status });
}

/**
 * POST /api/learning
 *   Practice (default):
 *     {"action":"start","itemId"} → loads the item's practice scenario (fresh state)
 *     {"action":"check","itemId"} → runs the item's auto-checks on the practice tenant
 *   Live ({"mode":"live","tenantId"}):
 *     preflight → what the run needs, creates and checks; nothing is written
 *     start     → opens a session and seeds the lab (needs writes unlocked; Prod needs `confirm`)
 *     check     → grades the real tenant
 *     finish    → deletes the seeded ids in `remove`, keeps the rest, ends the session
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as LearningBody;
  const found = body.itemId ? findLearningItem(body.itemId) : undefined;
  if (!found || !isPracticeItem(found.item)) return fail(404, "UNKNOWN_ITEM", "Unknown mission or lab.");
  const item = found.item;

  if (body.mode === "live") {
    const tenantId = body.tenantId ?? "";
    if (!tenantId || isSandboxTenantId(tenantId)) return fail(400, "VS_LEARN_LIVE_TENANT", "Pick a saved live tenant for a live run.");
    try {
      switch (body.action) {
        case "preflight":
          return NextResponse.json(await livePreflight(item, tenantId));
        case "start":
          return NextResponse.json(await liveStart(item, tenantId, body.confirm));
        case "check":
          return NextResponse.json(await liveCheck(item, tenantId));
        case "finish": {
          const remove = Array.isArray(body.remove) ? body.remove.map(String) : [];
          return NextResponse.json(await liveFinish(item, tenantId, remove));
        }
        default:
          return fail(400, "INVALID_ACTION", "action must be 'preflight', 'start', 'check' or 'finish'.");
      }
    } catch (e) {
      if (e instanceof LiveLearningError) return fail(e.status, e.messageId, e.message);
      const err = e as { status?: number; messageId?: string; messageDescription?: string };
      return fail(err.status ?? 502, err.messageId ?? "VS_LEARN_LIVE_ERROR", err.messageDescription ?? (e as Error).message);
    }
  }

  if (body.action === "start") {
    const state = loadSandboxScenario(item.scenario);
    return NextResponse.json({ ok: true, itemId: item.id, scenarioId: state.scenarioId });
  }

  if (body.action === "check") {
    return NextResponse.json(runChecks(item.id));
  }

  return fail(400, "INVALID_ACTION", "action must be 'start' or 'check'.");
}
