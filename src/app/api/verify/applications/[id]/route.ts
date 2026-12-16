import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  isSafeModeBlocked,
  safeModeBlockedPayload,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { deleteDemoApplication } from "@/lib/server/demo-crypto";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");

  if (!tenantId) {
    return NextResponse.json(
      { messageId: "MISSING_TENANT", messageDescription: "Missing tenantId parameter." },
      { status: 400 }
    );
  }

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
  const tenantId = searchParams.get("tenantId");
  const isDemo = searchParams.get("demoMode") === "true" || tenantId === "__demo__";

  if (isSafeModeBlocked(tenantId, Boolean(isDemo))) {
    return NextResponse.json(safeModeBlockedPayload(), {
      status: 403,
      headers: {
        "x-verify-upstream": `DELETE /v1.0/applications/${id} [BLOCKED: SAFE MODE]`,
      },
    });
  }

  if (isDemo) {
    const removed = deleteDemoApplication(id);
    if (!removed) {
      return NextResponse.json(
        { messageId: "NOT_FOUND", messageDescription: "Demo application not found." },
        { status: 404, headers: { "x-verify-upstream": `DELETE /v1.0/applications/${id} (demo)` } }
      );
    }
    return NextResponse.json(
      { ok: true, id, isDemo: true },
      { headers: { "x-verify-upstream": `DELETE /v1.0/applications/${id} (demo)` } }
    );
  }

  if (!tenantId) {
    return NextResponse.json(
      {
        messageId: "MISSING_TENANT",
        messageDescription: "Select a tenant or enable Demo Mode to delete an application.",
      },
      { status: 400 }
    );
  }

  try {
    const { headers } = await verifyApiRequest(
      tenantId,
      `/v1.0/applications/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    return NextResponse.json(
      { ok: true, id, isDemo: false },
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
