import { NextResponse } from "next/server";
import { inspectTokenOrSaml } from "@/lib/server/xray-inspector";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { DEMO_TENANT_URL } from "@/lib/server/demo-crypto";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      input: string;
      tenantId?: string;
      demoMode?: boolean;
      expectedClientId?: string;
      requestedScopes?: string[];
    };

    if (!body.input?.trim()) {
      return NextResponse.json(
        { messageDescription: "Paste a JWT, opaque access token, or SAMLResponse to inspect." },
        { status: 400 }
      );
    }

    let activeTenantUrl: string | undefined = body.demoMode ? DEMO_TENANT_URL : undefined;
    if (!body.demoMode && body.tenantId && body.tenantId !== "__demo__") {
      const tenant = await getTenantWithSecret(body.tenantId);
      if (tenant) {
        activeTenantUrl = tenant.tenantUrl;
      }
    }

    const result = await inspectTokenOrSaml({
      input: body.input,
      activeTenantUrl,
      expectedClientId: body.expectedClientId,
      demoMode: body.demoMode,
      requestedScopes: body.requestedScopes,
    });

    return NextResponse.json({ inspection: result });
  } catch (err) {
    return NextResponse.json(
      {
        messageDescription:
          err instanceof Error ? err.message : "Failed to inspect token or SAML assertion",
      },
      { status: 500 }
    );
  }
}
