import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  fetchBothDiscoveryDocs,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { DEMO_DISCOVERY_DOC, DEMO_TENANT_URL } from "@/lib/server/demo-crypto";

export const dynamic = "force-dynamic";

export interface Fido2RelyingParty {
  id: string;
  rpId: string;
  name: string;
  origins: string[];
  allowBackupEligible?: boolean;
  attestation?: string;
}

export interface ProtocolCapabilitiesPayload {
  tenantLabel: string;
  tenantUrl: string;
  isDemo: boolean;
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint?: string;
  parEndpoint?: string;
  supportsPar: boolean;
  supportsDpop: boolean;
  dpopAlgs: string[];
  supportsTokenExchange: boolean;
  supportsDeviceFlow: boolean;
  pkceMethods: string[];
  signingAlgs: string[];
  grantTypesSupported: string[];
  fido2Accessible: boolean;
  fido2Warning?: string;
  fido2RelyingParties: Fido2RelyingParty[];
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const isDemo = searchParams.get("demoMode") === "true" || tenantId === "__demo__";

  if (isDemo || !tenantId) {
    const payload: ProtocolCapabilitiesPayload = {
      tenantLabel: "Demo Tenant (demo.verify.ibm.com)",
      tenantUrl: DEMO_TENANT_URL,
      isDemo: true,
      issuer: DEMO_DISCOVERY_DOC.issuer,
      authorizationEndpoint: DEMO_DISCOVERY_DOC.authorization_endpoint,
      tokenEndpoint: DEMO_DISCOVERY_DOC.token_endpoint,
      userinfoEndpoint: DEMO_DISCOVERY_DOC.userinfo_endpoint,
      parEndpoint: `${DEMO_DISCOVERY_DOC.issuer}/par`,
      supportsPar: true,
      supportsDpop: true,
      dpopAlgs: ["ES256", "RS256"],
      supportsTokenExchange: true,
      supportsDeviceFlow: true,
      pkceMethods: DEMO_DISCOVERY_DOC.code_challenge_methods_supported ?? ["S256"],
      signingAlgs: DEMO_DISCOVERY_DOC.id_token_signing_alg_values_supported ?? ["RS256", "ES256"],
      grantTypesSupported: [
        ...(DEMO_DISCOVERY_DOC.grant_types_supported ?? []),
        "urn:ietf:params:oauth:grant-type:token-exchange",
      ],
      fido2Accessible: true,
      fido2RelyingParties: [
        {
          id: "rp-demo-default",
          rpId: "demo.verify.ibm.com",
          name: "Acme Cloud Verify Passkeys",
          origins: ["https://demo.verify.ibm.com", "https://portal.acme-corp.com"],
          allowBackupEligible: true,
          attestation: "none",
        },
        {
          id: "rp-demo-admin",
          rpId: "admin.acme-corp.com",
          name: "Hardware Security Key Admin RP",
          origins: ["https://admin.acme-corp.com"],
          allowBackupEligible: false,
          attestation: "direct",
        },
      ],
    };
    return NextResponse.json({ capabilities: payload });
  }

  const tenant = await getTenantWithSecret(tenantId);
  if (!tenant) {
    return NextResponse.json(
      { messageId: "TENANT_NOT_FOUND", messageDescription: "Tenant not found." },
      { status: 404 }
    );
  }

  let rawDisc: Record<string, unknown> = {};
  let primaryHeaders: Headers | undefined;
  let fido2Accessible = false;
  let fido2Warning: string | undefined;
  let fido2RelyingParties: Fido2RelyingParty[] = [];

  await Promise.all([
    // 1. Discovery. Prefer /oauth2: on Verify only it advertises DPoP and token exchange
    //    (the legacy /oidc/endpoint/default says DPoP "none"; seen live 2026-12-18).
    (async () => {
      try {
        const docs = await fetchBothDiscoveryDocs(tenant.tenantUrl);
        rawDisc = docs.oauth2 ?? docs.legacy ?? {};
      } catch {
        // fallback defaults below
      }
    })(),

    // 2. Live FIDO2 Relying Parties (read-only)
    (async () => {
      const fido2Endpoints = [
        "/v2.0/factors/fido2/relyingparties",
        "/v1.0/authnmethods/fido2/relyingparties",
      ];
      let lastErr = "Requires Read FIDO2 / Authenticators entitlement on API client.";
      for (const ep of fido2Endpoints) {
        try {
          const res = await verifyApiRequest<Record<string, unknown>>(tenantId, ep);
          primaryHeaders = res.headers;
          const list =
            (res.data?.relyingParties as Record<string, unknown>[] | undefined) ??
            (res.data?.fido2RelyingParties as Record<string, unknown>[] | undefined) ??
            (Array.isArray(res.data) ? (res.data as unknown as Record<string, unknown>[]) : []);
          fido2RelyingParties = list.map((rp, idx) => ({
            id: String(rp.id ?? `rp-${idx}`),
            rpId: String(rp.rpId ?? rp.id ?? tenant.tenantUrl.replace(/^https?:\/\//, "")),
            name: String(rp.name ?? rp.rpId ?? `Relying Party ${idx + 1}`),
            origins: Array.isArray(rp.origins) ? (rp.origins as string[]).map(String) : [],
            allowBackupEligible:
              typeof rp.allowBackupEligible === "boolean" ? rp.allowBackupEligible : undefined,
            attestation: typeof rp.attestation === "string" ? rp.attestation : undefined,
          }));
          fido2Accessible = true;
          return;
        } catch (err) {
          lastErr =
            err && typeof err === "object" && "messageDescription" in err
              ? String((err as { messageDescription: unknown }).messageDescription)
              : lastErr;
        }
      }
      fido2Accessible = false;
      fido2Warning = lastErr;
    })(),
  ]);

  const base = tenant.tenantUrl.replace(/\/+$/, "");
  const grantTypesSupported = Array.isArray(rawDisc.grant_types_supported)
    ? (rawDisc.grant_types_supported as string[])
    : [];
  const dpopAlgs = Array.isArray(rawDisc.dpop_signing_alg_values_supported)
    ? (rawDisc.dpop_signing_alg_values_supported as string[]).filter(
        (a) => a.toLowerCase() !== "none"
      )
    : [];
  const parEndpoint =
    typeof rawDisc.pushed_authorization_request_endpoint === "string"
      ? rawDisc.pushed_authorization_request_endpoint
      : undefined;

  const payload: ProtocolCapabilitiesPayload = {
    tenantLabel: `${tenant.label} (${tenant.environment})`,
    tenantUrl: base,
    isDemo: false,
    issuer:
      typeof rawDisc.issuer === "string" ? rawDisc.issuer : `${base}/oidc/endpoint/default`,
    authorizationEndpoint:
      typeof rawDisc.authorization_endpoint === "string"
        ? rawDisc.authorization_endpoint
        : `${base}/oidc/endpoint/default/authorize`,
    tokenEndpoint:
      typeof rawDisc.token_endpoint === "string"
        ? rawDisc.token_endpoint
        : `${base}/oidc/endpoint/default/token`,
    userinfoEndpoint:
      typeof rawDisc.userinfo_endpoint === "string"
        ? rawDisc.userinfo_endpoint
        : `${base}/oidc/endpoint/default/userinfo`,
    parEndpoint,
    supportsPar: Boolean(parEndpoint),
    supportsDpop: dpopAlgs.length > 0,
    dpopAlgs,
    supportsTokenExchange: grantTypesSupported.some((g) =>
      g.includes("token-exchange")
    ),
    supportsDeviceFlow: grantTypesSupported.some((g) => g.includes("device_code")),
    pkceMethods: Array.isArray(rawDisc.code_challenge_methods_supported)
      ? (rawDisc.code_challenge_methods_supported as string[])
      : ["S256"],
    signingAlgs: Array.isArray(rawDisc.id_token_signing_alg_values_supported)
      ? (rawDisc.id_token_signing_alg_values_supported as string[])
      : ["RS256"],
    grantTypesSupported,
    fido2Accessible,
    fido2Warning,
    fido2RelyingParties,
  };

  return NextResponse.json(
    { capabilities: payload },
    {
      headers: buildVerifyProxyResponseHeaders(
        "GET /.well-known/openid-configuration + /v2.0/factors/fido2/relyingparties",
        primaryHeaders
      ),
    }
  );
}
