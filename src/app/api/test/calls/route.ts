import { NextResponse } from "next/server";
import { callLogEnabled, clearCalls, lastSeq, listCalls } from "@/lib/server/call-log";

export const dynamic = "force-dynamic";

const off = () =>
  NextResponse.json(
    { messageId: "VS_CALL_LOG_OFF", messageDescription: "The call log is off. Start Verify Studio with VERIFY_STUDIO_CALL_LOG=1." },
    { status: 404 }
  );

/** GET /api/test/calls?since=N → masked Verify calls after sequence N (call log must be on). */
export async function GET(req: Request) {
  if (!callLogEnabled()) return off();
  const since = Number(new URL(req.url).searchParams.get("since") ?? 0) || 0;
  return NextResponse.json({ last: lastSeq(), calls: listCalls(since) });
}

/** DELETE /api/test/calls → empty the buffer (sequence numbers keep counting). */
export async function DELETE() {
  if (!callLogEnabled()) return off();
  clearCalls();
  return NextResponse.json({ last: lastSeq(), calls: [] });
}
