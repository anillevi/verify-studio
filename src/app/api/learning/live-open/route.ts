import { NextResponse } from "next/server";
import { listOpenSessions } from "@/lib/server/learning/session";

export const dynamic = "force-dynamic";

/** GET /api/learning/live-open?tenantId=… — item ids with a live run open on that tenant (ids only). */
export async function GET(req: Request) {
  const tenantId = new URL(req.url).searchParams.get("tenantId") ?? "";
  if (!tenantId) return NextResponse.json({ messageId: "VS_LEARN_BAD_REQUEST", messageDescription: "Send tenantId." }, { status: 400 });
  return NextResponse.json({ itemIds: [...new Set(listOpenSessions(tenantId).map((s) => s.itemId))] });
}
