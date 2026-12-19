import { NextResponse } from "next/server";
import { getSession, listLeftoverSessions } from "@/lib/server/learning/session";
import { LiveLearningError, cleanupSession } from "@/lib/server/learning/live-run";

export const dynamic = "force-dynamic";

/** GET /api/learning/leftovers: finished live runs that kept resources on a tenant. */
export async function GET() {
  const leftovers = listLeftoverSessions().map((s) => ({
    sessionId: s.id,
    itemId: s.itemId,
    tenantId: s.tenantId,
    tenantLabel: s.tenantLabel,
    endedAt: s.endedAt,
    seeded: s.seeded,
  }));
  return NextResponse.json({ leftovers });
}

/** POST /api/learning/leftovers {sessionId, remove: id[]}: deletes those lab resources (writes must be unlocked). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { sessionId?: string; remove?: unknown };
  const s = body.sessionId ? getSession(body.sessionId) : undefined;
  if (!s || !s.endedAt) {
    return NextResponse.json({ messageId: "VS_LEARN_NO_LEFTOVERS", messageDescription: "No finished run with that id." }, { status: 404 });
  }
  const remove = Array.isArray(body.remove) ? body.remove.map(String) : [];
  try {
    return NextResponse.json(await cleanupSession(s, remove));
  } catch (e) {
    if (e instanceof LiveLearningError) {
      return NextResponse.json({ messageId: e.messageId, messageDescription: e.message }, { status: e.status });
    }
    throw e;
  }
}
