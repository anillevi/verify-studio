import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { listOf, summarizeConsents, toConsentView, toPurposeView, toRuleView, RULE_DECISIONS, type ConsentSummary, type PurposeView, type RuleView } from "@/lib/privacy/model";
import { reviewPrivacy, type PrivacyFinding } from "@/lib/privacy/review";

export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;
type Err = { status?: number; messageId?: string; messageDescription?: string };

export interface PrivacyPayload {
  sandbox: boolean;
  purposes: PurposeView[];
  accessTypes: { id: string; name: string }[];
  rules: RuleView[];
  ruleList: string[];
  /** Counts only. Consent records (who consented to what) never leave the server. */
  consentSummary: ConsentSummary[];
  consentTotal: number;
  findings: PrivacyFinding[];
  warnings: string[];
}

async function read(tenantId: string, path: string, need: string, warnings: string[]): Promise<unknown> {
  try {
    return (await verifyApiRequest<unknown>(tenantId, path)).data;
  } catch (e) {
    warnings.push(`Couldn't read ${path.split("/").pop()} (${(e as Err).status ?? "error"}). This needs ${need}.`);
    return null;
  }
}

/**
 * GET /api/verify/privacy: purposes, access types, rules and policy order (readPurpose /
 * readPrivacyPolicy) and consent counts (readPrivacyConsent). All reads.
 */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  const warnings: string[] = [];
  const [p, a, r, pol, c] = await Promise.all([
    read(tenantId, "/config/v1.0/privacy/purposes", "readPurpose or managePurpose", warnings),
    read(tenantId, "/config/v1.0/privacy/access-types", "readPurpose or readPrivacyPolicy", warnings),
    read(tenantId, "/config/v1.0/privacy/rules", "readPrivacyPolicy", warnings),
    read(tenantId, "/config/v1.0/privacy/policies/default", "readPrivacyPolicy", warnings),
    read(tenantId, "/config/v1.0/privacy/consents", "readPrivacyConsent", warnings),
  ]);
  if (p === null && r === null && pol === null) {
    return NextResponse.json({ messageId: "VS_PRIVACY_ERROR", messageDescription: warnings[0] ?? "Couldn't read data privacy settings." }, { status: 502 });
  }
  const purposes = listOf(p, "purposes").map(toPurposeView);
  const rules = listOf(r, "rules", "results").map(toRuleView);
  const ruleList = Array.isArray((pol as Json | null)?.ruleList) ? ((pol as Json).ruleList as unknown[]).map(String) : [];
  const consents = listOf(c, "consents").map(toConsentView);
  const now = Math.floor(Date.now() / 1000);
  const body: PrivacyPayload = {
    sandbox: isSandboxTenantId(tenantId),
    purposes,
    accessTypes: listOf(a, "access-types", "accessTypes").map((x) => ({ id: String(x.id ?? ""), name: String(x.name ?? x.id ?? "") })),
    rules,
    ruleList,
    consentSummary: summarizeConsents(consents, now),
    consentTotal: typeof (c as Json | null)?.total === "number" ? Number((c as Json).total) : consents.length,
    findings: reviewPrivacy(ruleList, rules, purposes, now),
    warnings,
  };
  return NextResponse.json(body);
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
