import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  isSafeModeBlocked,
  safeModeBlockedPayload,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ grantId: string }> }
) {
  const { grantId } = await context.params;
  const { searchParams } = new URL(req.url);
  const tenantId = resolveTenantIdFromSearch(searchParams);
  const isDemo = isSandboxTenantId(tenantId);

  if (isSafeModeBlocked(tenantId, isDemo)) {
    return NextResponse.json(safeModeBlockedPayload(), {
      status: 403,
      headers: {
        "x-verify-upstream": `DELETE /v1.0/appgrants/${grantId} [BLOCKED: SAFE MODE]`,
      },
    });
  }

  try {
    const { headers } = await verifyApiRequest(
      tenantId,
      `/v1.0/appgrants/${encodeURIComponent(grantId)}`,
      { method: "DELETE" }
    );
    return NextResponse.json(
      { revoked: true, grantId, isDemo },
      {
        headers: buildVerifyProxyResponseHeaders(
          `DELETE /v1.0/appgrants/${grantId}`,
          headers
        ),
      }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "REVOKE_GRANT_FAILED",
        messageDescription:
          apiErr?.messageDescription ?? "Unable to revoke OAuth grant in IBM Verify.",
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders(
          `DELETE /v1.0/appgrants/${grantId}`,
          apiErr?.upstreamHeaders
        ),
      }
    );
  }
}
