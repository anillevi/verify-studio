import { NextResponse } from "next/server";
import { findLearningItem, isPracticeItem } from "@/lib/learning/content";
import { runChecks } from "@/lib/server/learning/checks";
import { loadSandboxScenario } from "@/lib/server/sandbox/state";

export const dynamic = "force-dynamic";

/**
 * POST /api/learning
 *   {"action":"start","itemId":"..."} → loads the item's practice scenario (fresh state)
 *   {"action":"check","itemId":"..."} → runs the item's auto-checks on the practice tenant
 *
 * Only the practice tenant is touched; live tenants are never read or written here.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { action?: string; itemId?: string };
  const found = body.itemId ? findLearningItem(body.itemId) : undefined;
  if (!found || !isPracticeItem(found.item)) {
    return NextResponse.json(
      { messageId: "UNKNOWN_ITEM", messageDescription: "Unknown mission or lab." },
      { status: 404 }
    );
  }

  if (body.action === "start") {
    const state = loadSandboxScenario(found.item.scenario);
    return NextResponse.json({ ok: true, itemId: found.item.id, scenarioId: state.scenarioId });
  }

  if (body.action === "check") {
    return NextResponse.json(runChecks(found.item.id));
  }

  return NextResponse.json(
    { messageId: "INVALID_ACTION", messageDescription: "action must be 'start' or 'check'." },
    { status: 400 }
  );
}
