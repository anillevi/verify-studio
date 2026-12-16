import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  isSafeModeBlocked,
  safeModeBlockedPayload,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PUT(
  req: Request,
  context: { params: Promise<{ themeId: string }> }
) {
  const { themeId } = await context.params;
  try {
    const body = (await req.json()) as {
      tenantId?: string;
      demoMode?: boolean;
      css: string;
    };

    const isDemo = Boolean(body.demoMode) || body.tenantId === "__demo__" || !body.tenantId;

    if (isSafeModeBlocked(body.tenantId, Boolean(isDemo))) {
      return NextResponse.json(safeModeBlockedPayload(), {
        status: 403,
        headers: {
          "x-verify-upstream": `PUT /v1.0/branding/themes/${themeId}/templates/common/styles.css [BLOCKED: SAFE MODE]`,
        },
      });
    }

    if (!body.css?.trim()) {
      return NextResponse.json(
        { messageId: "EMPTY_CSS", messageDescription: "CSS payload cannot be empty." },
        { status: 400 }
      );
    }

    if (isDemo) {
      return NextResponse.json({
        ok: true,
        themeId,
        bytesPushed: body.css.length,
        message: `Pushed ${body.css.length} bytes of validated CSS to theme '${themeId}' (Demo Mode).`,
        isDemo: true,
      });
    }

    const apiPath = `/v1.0/branding/themes/${encodeURIComponent(themeId)}/templates/common/styles.css`;
    const { headers } = await verifyApiRequest(body.tenantId!, apiPath, {
      method: "PUT",
      headers: {
        "Content-Type": "text/css",
        Accept: "application/json",
      },
      body: body.css,
    });

    return NextResponse.json(
      {
        ok: true,
        themeId,
        bytesPushed: body.css.length,
        message: `Uploaded templates/common/styles.css (${body.css.length} bytes) to IBM Verify theme '${themeId}'.`,
        isDemo: false,
      },
      { headers: buildVerifyProxyResponseHeaders(`PUT ${apiPath}`, headers) }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "THEME_PUSH_FAILED",
        messageDescription:
          apiErr?.messageDescription ?? "Unable to upload theme CSS to IBM Verify.",
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders(
          `PUT /v1.0/branding/themes/${themeId}`,
          apiErr?.upstreamHeaders
        ),
      }
    );
  }
}
