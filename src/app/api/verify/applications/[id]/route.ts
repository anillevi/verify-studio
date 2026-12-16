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

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const tenantId = resolveTenantIdFromSearch(searchParams);

  try {
    const { data, headers } = await verifyApiRequest<Record<string, unknown>>(
      tenantId,
      `/v1.0/applications/${encodeURIComponent(id)}`
    );
    return NextResponse.json(
      { application: data },
      { headers: buildVerifyProxyResponseHeaders(`GET /v1.0/applications/${id}`, headers) }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "VERIFY_API_ERROR",
        messageDescription:
          apiErr?.messageDescription ?? "Failed to fetch application detail.",
        raw: apiErr?.raw,
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders(
          `GET /v1.0/applications/${id}`,
          apiErr?.upstreamHeaders
        ),
      }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const tenantId = resolveTenantIdFromSearch(searchParams);
  const isDemo = isSandboxTenantId(tenantId);

  if (isSafeModeBlocked(tenantId, isDemo)) {
    return NextResponse.json(safeModeBlockedPayload(), {
      status: 403,
      headers: {
        "x-verify-upstream": `DELETE /v1.0/applications/${id} [BLOCKED: SAFE MODE]`,
      },
    });
  }

  try {
    const { headers } = await verifyApiRequest(
      tenantId,
      `/v1.0/applications/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    return NextResponse.json(
      { ok: true, id, isDemo },
      { headers: buildVerifyProxyResponseHeaders(`DELETE /v1.0/applications/${id}`, headers) }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "DELETE_FAILED",
        messageDescription:
          apiErr?.messageDescription ?? "Failed to delete application from IBM Verify.",
        raw: apiErr?.raw,
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders(
          `DELETE /v1.0/applications/${id}`,
          apiErr?.upstreamHeaders
        ),
      }
    );
  }
}
