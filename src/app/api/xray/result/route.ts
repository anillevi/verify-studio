import { NextResponse } from "next/server";
import { getCompletedRunResult } from "@/lib/server/xray-session-store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const runId = searchParams.get("runId");
  if (!runId) {
    return NextResponse.json({ messageDescription: "Missing runId" }, { status: 400 });
  }
  const result = getCompletedRunResult(runId);
  if (!result) {
    return NextResponse.json({ messageDescription: "Run result expired or not found" }, { status: 404 });
  }
  return NextResponse.json({ runResult: result });
}
