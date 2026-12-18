import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { toSourceView, type IdentitySourceView } from "@/lib/idsources/model";
import { reviewSources, signInView, type SignInView, type SourceFinding } from "@/lib/idsources/review";

export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;
type Err = { status?: number; messageId?: string; messageDescription?: string };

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
 * GET /api/verify/identity-sources: sources, the sign-in page they produce, and a review.
 * GET /v2.0/identitysources + /v1.0/identitysourcetypes (readIdentitySources or
 * manageIdentitySources), GET /v1.0/config/firstfactorpolicy (tenantadmin or readIdentitySources).
 * Property values never leave the server: the view keeps only flags and whether secrets are masked.
 */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  const warnings: string[] = [];
  try {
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
    const payload: IdentitySourcesPayload = {
      sandbox: isSandboxTenantId(tenantId),
      sources,
      user: signInView(sources, "user"),
      admin: signInView(sources, "admin"),
      findings: reviewSources(sources),
      firstFactorPolicies,
      warnings,
    };
    return NextResponse.json(payload);
  } catch (e) {
    const err = e as Err;
    const hint = err.status === 403 ? " The API client needs readIdentitySources (or manageIdentitySources)." : "";
    return NextResponse.json({ messageId: err.messageId ?? "VS_IDSOURCES_ERROR", messageDescription: (err.messageDescription ?? "Couldn't read identity sources.") + hint }, { status: err.status ?? 502 });
  }
}

interface PutBody {
  tenantId?: string;
  demoMode?: boolean;
  sourceId?: string;
  enabled?: boolean;
  /** Only sign-in display, JIT and linking flags. */
  flags?: Record<string, boolean>;
}

/**
 * PUT /api/verify/identity-sources: practice tenant only. Live identity sources change who
 * can sign in for every app; Verify Studio leaves those edits to the admin console.
 */
export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as PutBody;
  const tenantId = resolveTenantId(body);
  if (!isSandboxTenantId(tenantId)) {
    return NextResponse.json(
      { messageId: "VS_IDSOURCES_LIVE_READ_ONLY", messageDescription: "Live identity sources are read-only here. Change them in Authentication → Identity providers or Security → Sign-in options." },
      { status: 403 },
    );
  }
  if (!body.sourceId) return NextResponse.json({ messageId: "VS_IDSOURCES_BAD_REQUEST", messageDescription: "Send sourceId." }, { status: 400 });
  const properties = Object.entries(body.flags ?? {}).map(([key, v]) => ({ key, value: String(v === true) }));
  try {
    await verifyApiRequest(tenantId, `/v2.0/identitysources/${encodeURIComponent(body.sourceId)}`, {
      method: "PUT",
      body: JSON.stringify({ ...(typeof body.enabled === "boolean" ? { enabled: body.enabled } : {}), properties }),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as Err;
    return NextResponse.json({ messageId: err.messageId ?? "VS_IDSOURCES_ERROR", messageDescription: err.messageDescription ?? "Couldn't save." }, { status: err.status ?? 502 });
  }
}
