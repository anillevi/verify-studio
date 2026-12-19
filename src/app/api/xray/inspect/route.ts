import { NextResponse } from "next/server";
import { recordLiveEvidenceAnyTenant } from "@/lib/server/learning/session";
import { inspectTokenOrSaml } from "@/lib/server/xray-inspector";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { DEMO_TENANT_URL } from "@/lib/server/demo-crypto";
import { applyExpectationDiagnostics } from "@/lib/server/xray-expectations";
import { XRAY_CASES, isXRayCaseId } from "@/lib/server/xray-cases";
import { getSandboxState } from "@/lib/server/sandbox/state";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      input: string;
      tenantId?: string;
      demoMode?: boolean;
      expectedClientId?: string;
      requestedScopes?: string[];
      expectedNonce?: string;
      expectedClaims?: string[];
      /** Token X-Ray case file being worked on (practice only). */
      caseId?: string;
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

    const caseCtx = isXRayCaseId(body.caseId) ? XRAY_CASES[body.caseId].context : undefined;
    const inspected = await inspectTokenOrSaml({
      input: body.input,
      activeTenantUrl,
      expectedClientId: caseCtx?.expectedClientId ?? body.expectedClientId,
      demoMode: body.demoMode,
      requestedScopes: caseCtx?.requestedScopes ?? body.requestedScopes,
    });
    const result = applyExpectationDiagnostics(inspected, {
      expectedNonce: caseCtx?.expectedNonce ?? body.expectedNonce,
      expectedClaims: caseCtx?.expectedClaims ?? body.expectedClaims,
    });
    if (caseCtx && isXRayCaseId(body.caseId)) {
      const seen = getSandboxState().xray.inspected;
      if (!seen.includes(body.caseId)) seen.push(body.caseId);
      recordLiveEvidenceAnyTenant("xray-inspected", body.caseId);
    }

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
