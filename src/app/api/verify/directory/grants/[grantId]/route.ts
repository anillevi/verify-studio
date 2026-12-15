import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  isSafeModeBlocked,
  safeModeBlockedPayload,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { getDemoDirectoryStore } from "@/lib/server/verify-scim";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ grantId: string }> }
) {
  const { grantId } = await context.params;
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const userId = searchParams.get("userId") ?? "";
  const isDemo = searchParams.get("demoMode") === "true" || tenantId === "__demo__";

  if (isSafeModeBlocked(req, isDemo)) {
    return NextResponse.json(safeModeBlockedPayload(), {
      status: 403,
      headers: {
        "x-verify-upstream": `DELETE /v1.0/endpoint/default/grants/${grantId} [BLOCKED: SAFE MODE]`,
      },
    });
  }

  if (isDemo || !tenantId) {
    const store = getDemoDirectoryStore();
    if (userId && store.grantsByUser[userId]) {
      store.grantsByUser[userId] = store.grantsByUser[userId].filter((g) => g.id !== grantId);
    } else {
      for (const key of Object.keys(store.grantsByUser)) {
        store.grantsByUser[key] = store.grantsByUser[key].filter((g) => g.id !== grantId);
      }
    }
    return NextResponse.json({ revoked: true, grantId, isDemo: true });
  }

  try {
    const { headers } = await verifyApiRequest(
      tenantId,
      `/v1.0/endpoint/default/grants/${encodeURIComponent(grantId)}`,
      { method: "DELETE" }
    );
    return NextResponse.json(
      { revoked: true, grantId, isDemo: false },
      {
        headers: buildVerifyProxyResponseHeaders(
          `DELETE /v1.0/endpoint/default/grants/${grantId}`,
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
          `DELETE /v1.0/endpoint/default/grants/${grantId}`,
          apiErr?.upstreamHeaders
        ),
      }
    );
  }
}
