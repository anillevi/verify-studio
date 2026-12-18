import { NextResponse } from "next/server";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { fetchOidcDiscovery } from "@/lib/server/verify-client";
import { DEMO_DISCOVERY_DOC, getDemoKeyBundle } from "@/lib/server/demo-crypto";
import { isSandboxTenantId } from "@/lib/server/sandbox/tenant";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const demoMode = searchParams.get("demoMode") === "true" || (tenantId !== null && isSandboxTenantId(tenantId));

  // Practice tenant: its own legacy discovery document (the issuer demo tokens use) and the
  // public key that really signs them, so a learner can verify a demo token by hand.
  if (demoMode) {
    const { publicJwk } = await getDemoKeyBundle();
    return NextResponse.json({
      discovery: DEMO_DISCOVERY_DOC,
      discoveryEndpoint: `${DEMO_DISCOVERY_DOC.issuer}/.well-known/openid-configuration`,
      jwks: { keys: [publicJwk] },
      isDemo: true,
    });
  }

  if (!tenantId) {
    return NextResponse.json(
      { messageId: "MISSING_TENANT", messageDescription: "Missing tenantId parameter." },
      { status: 400 }
    );
  }

  const tenant = await getTenantWithSecret(tenantId);
  if (!tenant) {
    return NextResponse.json(
      { messageId: "TENANT_NOT_FOUND", messageDescription: "Tenant not found." },
      { status: 404 }
    );
  }

  try {
    const { discovery, discoveryEndpoint } = await fetchOidcDiscovery(tenant.tenantUrl);
    return NextResponse.json({
      discovery,
      discoveryEndpoint,
      isDemo: false,
    });
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "DISCOVERY_FAILED",
        messageDescription:
          apiErr?.messageDescription ?? "Unable to retrieve OIDC discovery document.",
      },
      { status: apiErr?.status ?? 502 }
    );
  }
}
