import { NextResponse } from "next/server";
import { buildVerifyProxyResponseHeaders } from "@/lib/server/verify-client";
import { loadCallerFactors } from "@/lib/server/mfa-factors";
import { isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = resolveTenantIdFromSearch(searchParams);
  const userId = searchParams.get("userId")?.trim();
  const isDemo = isSandboxTenantId(tenantId);

  if (!userId) {
    return NextResponse.json(
      { messageId: "MISSING_USER_ID", messageDescription: "Missing userId parameter." },
      { status: 400 }
    );
  }

  try {
    const r = await loadCallerFactors(tenantId, userId);
    return NextResponse.json(
      { user: r.user, factors: r.factors, factorsAccessible: r.factorsAccessible, factorsWarning: r.factorsWarning, isDemo },
      { headers: buildVerifyProxyResponseHeaders(`GET /v2.0/factors?search=userId="${userId}"`, r.headers) }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "USER_FETCH_ERROR",
        messageDescription: apiErr?.messageDescription ?? "Unable to fetch user profile from IBM Verify.",
      },
      { status: apiErr?.status ?? 502, headers: buildVerifyProxyResponseHeaders(`GET /v2.0/Users/${userId}`, apiErr?.upstreamHeaders) }
    );
  }
}
