import { NextResponse } from "next/server";
import { recordLiveAnswerAnyTenant } from "@/lib/server/learning/session";
import { VISHING_DRILLS, gradeDrill, publicDrill } from "@/lib/server/vishing-drills";
import { getSandboxState } from "@/lib/server/sandbox/state";

export const dynamic = "force-dynamic";

/** GET: the drills, without answers. */
export async function GET() {
  return NextResponse.json({ drills: VISHING_DRILLS.map(publicDrill) });
}

/** POST {id, decision}: grade one call and record the answer on the practice tenant. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { id?: string; decision?: string };
  const graded = body.id && body.decision ? gradeDrill(body.id, body.decision) : null;
  if (!graded) return NextResponse.json({ messageId: "VS_DRILL_UNKNOWN", messageDescription: "Unknown drill." }, { status: 400 });
  getSandboxState().helpdesk.drills[body.id!] = body.decision!;
  recordLiveAnswerAnyTenant("drills", body.id!, body.decision!);
  return NextResponse.json(graded);
}
