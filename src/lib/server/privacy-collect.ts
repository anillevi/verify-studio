/** Read-only privacy collection, shared by /api/verify/privacy and the Posture Auditor. */
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId } from "@/lib/server/sandbox/tenant";
import { listOf, summarizeConsents, toConsentView, toPurposeView, toRuleView, type ConsentSummary, type PurposeView, type RuleView } from "@/lib/privacy/model";
import { reviewPrivacy, type PrivacyFinding } from "@/lib/privacy/review";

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
 * Purposes, access types, rules and policy order (readPurpose / readPrivacyPolicy) and consent
 * counts (readPrivacyConsent). All reads. Throws when none of purposes, rules or policy can be read.
 */
export async function collectPrivacy(tenantId: string): Promise<PrivacyPayload> {
  const warnings: string[] = [];
  const [p, a, r, pol, c] = await Promise.all([
    read(tenantId, "/config/v1.0/privacy/purposes", "readPurpose or managePurpose", warnings),
    read(tenantId, "/config/v1.0/privacy/access-types", "readPurpose or readPrivacyPolicy", warnings),
    read(tenantId, "/config/v1.0/privacy/rules", "readPrivacyPolicy", warnings),
    read(tenantId, "/config/v1.0/privacy/policies/default", "readPrivacyPolicy", warnings),
    read(tenantId, "/config/v1.0/privacy/consents", "readPrivacyConsent", warnings),
  ]);
  if (p === null && r === null && pol === null) {
    throw { status: 502, messageId: "VS_PRIVACY_ERROR", messageDescription: warnings[0] ?? "Couldn't read data privacy settings." };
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
  return body;
}
