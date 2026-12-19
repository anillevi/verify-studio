import { NextResponse } from "next/server";
import { recordLiveAnswerAnyTenant } from "@/lib/server/learning/session";
import { XRAY_CASES, buildXRayCaseToken, isXRayCaseId } from "@/lib/server/xray-cases";
import { getSandboxState } from "@/lib/server/sandbox/state";

export const dynamic = "force-dynamic";

/**
 * Token X-Ray case files (practice only; no tenant involved).
 *   GET                 → list of cases (without answers)
 *   GET ?id=<case>      → the case plus its broken token
 *   POST {id, answer}   → record the learner's diagnosis; returns whether it's right and why
 */
function publicCase(id: keyof typeof XRAY_CASES) {
  const c = XRAY_CASES[id];
  return { id: c.id, title: c.title, facts: c.facts, question: c.question, options: c.options, context: c.context };
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ cases: Object.keys(XRAY_CASES).map((k) => publicCase(k as keyof typeof XRAY_CASES)) });
  if (!isXRayCaseId(id)) {
    return NextResponse.json({ messageId: "UNKNOWN_CASE", messageDescription: "Unknown case file." }, { status: 404 });
  }
  return NextResponse.json({ case: publicCase(id), token: await buildXRayCaseToken(id) });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { id?: string; answer?: string };
  if (!isXRayCaseId(body.id)) {
    return NextResponse.json({ messageId: "UNKNOWN_CASE", messageDescription: "Unknown case file." }, { status: 404 });
  }
  const c = XRAY_CASES[body.id];
  if (!c.options.some((o) => o.id === body.answer)) {
    return NextResponse.json({ messageId: "INVALID_ANSWER", messageDescription: "Pick one of the options." }, { status: 400 });
  }
  getSandboxState().xray.diagnoses[c.id] = body.answer!;
  recordLiveAnswerAnyTenant("xray-diagnoses", c.id, body.answer!);
  return NextResponse.json({ correct: body.answer === c.correct, explanation: c.explanation });
}
