import { NextResponse } from "next/server";
import { getSandboxState } from "@/lib/server/sandbox/state";
import { DEV_HOST, PROD_HOST, devSnapshot } from "@/lib/server/sandbox/sync-lab";

export const dynamic = "force-dynamic";

/** GET /api/verify/sync/practice — the Dev snapshot file used by the promotion labs. */
export async function GET() {
  return NextResponse.json({ snapshot: devSnapshot(getSandboxState()), suggestedMappings: [{ from: DEV_HOST, to: PROD_HOST }] });
}
