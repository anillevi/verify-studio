import { NextResponse } from "next/server";
import { recordLiveEvidence } from "@/lib/server/learning/session";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { collectIdentitySources } from "@/lib/server/idsources-collect";

export const dynamic = "force-dynamic";

type Err = { status?: number; messageId?: string; messageDescription?: string };

export type { IdentitySourcesPayload } from "@/lib/server/idsources-collect";

/** GET /api/verify/identity-sources: sources, the sign-in page they produce, and a review. */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  try {
    const payload = await collectIdentitySources(tenantId);
    if (!isSandboxTenantId(tenantId)) recordLiveEvidence(tenantId, "viewed", "identity-sources");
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
