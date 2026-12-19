import { NextResponse } from "next/server";
import { recordLiveAnswerAnyTenant, recordLiveEvidenceAnyTenant } from "@/lib/server/learning/session";
import { HAR_CASES, gradeHarCase, publicHarCase } from "@/lib/server/har-cases";
import { getSandboxState } from "@/lib/server/sandbox/state";

export const dynamic = "force-dynamic";

/**
 * GET: the case list (no answers). GET ?opened=<id> records that the learner
 * loaded the case's HAR. POST {id, answer}: grade and record the diagnosis.
 * The HAR itself never comes here: it is built and analysed in the browser.
 */
export async function GET(req: Request) {
  const opened = new URL(req.url).searchParams.get("opened");
  if (opened) {
    if (!HAR_CASES.some((c) => c.id === opened)) {
      return NextResponse.json({ messageId: "VS_HAR_CASE_UNKNOWN", messageDescription: "Unknown case." }, { status: 404 });
    }
    const s = getSandboxState();
    if (!s.har.opened.includes(opened)) s.har.opened.push(opened);
    recordLiveEvidenceAnyTenant("har-opened", opened);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ cases: HAR_CASES.map(publicHarCase) });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { id?: string; answer?: string };
  const graded = body.id && body.answer ? gradeHarCase(body.id, body.answer) : null;
  if (!graded) return NextResponse.json({ messageId: "VS_HAR_CASE_UNKNOWN", messageDescription: "Unknown case." }, { status: 400 });
  getSandboxState().har.diagnoses[body.id!] = body.answer!;
  recordLiveAnswerAnyTenant("har-diagnoses", body.id!, body.answer!);
  return NextResponse.json(graded);
}
