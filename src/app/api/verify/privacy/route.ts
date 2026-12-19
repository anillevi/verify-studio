import { NextResponse } from "next/server";
import { recordLiveEvidence } from "@/lib/server/learning/session";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { RULE_DECISIONS } from "@/lib/privacy/model";
import { collectPrivacy } from "@/lib/server/privacy-collect";

export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;
type Err = { status?: number; messageId?: string; messageDescription?: string };

export type { PrivacyPayload } from "@/lib/server/privacy-collect";

/** GET /api/verify/privacy: purposes, rules, policy order and consent counts. All reads. */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  try {
    const payload = await collectPrivacy(tenantId);
    if (!isSandboxTenantId(tenantId)) recordLiveEvidence(tenantId, "viewed", "privacy");
    return NextResponse.json(payload);
  } catch (e) {
    const err = e as Err;
    return NextResponse.json({ messageId: err.messageId ?? "VS_PRIVACY_ERROR", messageDescription: err.messageDescription ?? "Couldn't read data privacy settings." }, { status: err.status ?? 502 });
  }
}

const bad = (m: string) => NextResponse.json({ messageId: "VS_PRIVACY_BAD_REQUEST", messageDescription: m }, { status: 400 });

/**
 * PUT /api/verify/privacy: practice tenant only.
 * - { action: "order", ruleList }: PUT /config/v1.0/privacy/policies/default (IBM: managePrivacyPolicy, 204).
 * - { action: "rule", ruleId, decision?, assentUIDefault? }: GET the rule, then PUT it back with the
 *   change (IBM requires name, legalCategory, decision, conditions).
 */
export async function PUT(req: Request) {
  const body = (await req.json().catch(() => null)) as Json | null;
  if (!body) return bad("Send a JSON body.");
  const tenantId = resolveTenantId(body);
  if (!isSandboxTenantId(tenantId)) {
    return NextResponse.json(
      { messageId: "VS_PRIVACY_LIVE_READ_ONLY", messageDescription: "Privacy settings are read-only for live tenants here. Change them in Data privacy & consent → Data privacy policy." },
      { status: 403 }
    );
  }
  try {
    if (body.action === "order") {
      if (!Array.isArray(body.ruleList) || body.ruleList.some((x) => typeof x !== "string") || body.ruleList.length > 50) return bad("ruleList must be up to 50 rule ids.");
      await verifyApiRequest(tenantId, "/config/v1.0/privacy/policies/default", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ruleList: body.ruleList }) });
      return NextResponse.json({ ok: true });
    }
    if (body.action === "rule") {
      if (typeof body.ruleId !== "string" || !body.ruleId) return bad("ruleId is required.");
      if (body.decision !== undefined && !(RULE_DECISIONS as unknown[]).includes(body.decision)) return bad("decision must be ALLOW, DENY, ASSENT_IMPLICIT or ASSENT_EXPLICIT.");
      if (body.assentUIDefault !== undefined && typeof body.assentUIDefault !== "boolean") return bad("assentUIDefault must be true or false.");
      const path = `/config/v1.0/privacy/rules/${encodeURIComponent(body.ruleId)}`;
      const cur = (await verifyApiRequest<Json>(tenantId, path)).data;
      const next: Json = { ...cur };
      delete next.id;
      if (body.decision !== undefined) next.decision = { ...((cur.decision as Json) ?? {}), result: body.decision };
      if (body.assentUIDefault !== undefined) next.assentUIDefault = body.assentUIDefault;
      await verifyApiRequest(tenantId, path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      return NextResponse.json({ ok: true });
    }
    return bad("action must be order or rule.");
  } catch (e) {
    const x = e as Err;
    return NextResponse.json({ messageId: x.messageId ?? "VS_PRIVACY_ERROR", messageDescription: x.messageDescription ?? "The change failed." }, { status: x.status ?? 500 });
  }
}
