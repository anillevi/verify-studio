/** Read-only identity source collection, shared by /api/verify/identity-sources and the Posture Auditor. */
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId } from "@/lib/server/sandbox/tenant";
import { toSourceView, type IdentitySourceView } from "@/lib/idsources/model";
import { reviewSources, signInView, type SignInView, type SourceFinding } from "@/lib/idsources/review";

type Json = Record<string, unknown>;

export interface IdentitySourcesPayload {
  sandbox: boolean;
  sources: IdentitySourceView[];
  user: SignInView;
  admin: SignInView;
  findings: SourceFinding[];
  /** GET /v1.0/config/firstfactorpolicy, or null when it couldn't be read. */
  firstFactorPolicies: string[] | null;
  warnings: string[];
}

/**
 * GET /v2.0/identitysources + /v1.0/identitysourcetypes (readIdentitySources or
 * manageIdentitySources), GET /v1.0/config/firstfactorpolicy (tenantadmin or readIdentitySources).
 * Property values never leave the server: the view keeps only flags and whether secrets are masked.
 * Throws the verifyApiRequest error when sources can't be read.
 */
export async function collectIdentitySources(tenantId: string): Promise<IdentitySourcesPayload> {
  const warnings: string[] = [];
  const [src, types] = await Promise.all([
    verifyApiRequest<{ identitySources?: Json[] }>(tenantId, "/v2.0/identitysources"),
    verifyApiRequest<{ identitySourceTypes?: Json[] }>(tenantId, "/v1.0/identitysourcetypes").catch(() => {
      warnings.push("Couldn't read identity source types; provider names may be missing.");
      return { data: { identitySourceTypes: [] as Json[] } };
    }),
  ]);
  const tmap = new Map((types.data.identitySourceTypes ?? []).map((t) => [Number(t.id), t]));
  const sources = (src.data.identitySources ?? []).map((s) => toSourceView(s, tmap));
  let firstFactorPolicies: string[] | null = null;
  try {
    const ff = await verifyApiRequest<{ policies?: unknown[] }>(tenantId, "/v1.0/config/firstfactorpolicy");
    firstFactorPolicies = (ff.data.policies ?? []).map(String);
  } catch {
    warnings.push("Couldn't read the first-factor policy (needs readIdentitySources).");
  }
  return {
    sandbox: isSandboxTenantId(tenantId),
    sources,
    user: signInView(sources, "user"),
    admin: signInView(sources, "admin"),
    findings: reviewSources(sources),
    firstFactorPolicies,
    warnings,
  };
}
