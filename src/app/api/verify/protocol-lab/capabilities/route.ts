import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  fetchBothDiscoveryDocs,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { getSandboxTenant, isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { sandboxDiscovery } from "@/lib/server/sandbox/oauth-lab";

export const dynamic = "force-dynamic";

/** IBM FidoRelyingPartyConfig_2.0 (reference list_4), the fields the lab shows. */
export interface Fido2RelyingParty {
  id: string;
  rpId: string;
  name: string;
  origins: string[];
  enabled?: boolean;
  /** IBM: "The attestation types that are accepted by this relying party". */
  attestationTypes: string[];
  /** IBM: "The default credProtect option enforced for attestations". */
  credProtect?: string;
  /** metadataConfig.enforcement: "whether matching and valid metadata is required". */
  metadataEnforced?: boolean;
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

const FIDO2_RPS = "/config/v2.0/factors/fido2/relyingparties";

/**
 * GET /api/verify/protocol-lab/capabilities: discovery (prefers /oauth2, which on Verify is the
 * only one that advertises DPoP and token exchange) and FIDO2 relying parties (GET
 * /config/v2.0/factors/fido2/relyingparties, readMFAMethods or manageMFAMethods). The practice
 * tenant answers the same way, from its own discovery documents and fake Verify API.
 */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  const sandbox = isSandboxTenantId(tenantId);
  const tenant = sandbox ? getSandboxTenant() : await getTenantWithSecret(tenantId);
  if (!tenant) {
    return NextResponse.json({ messageId: "TENANT_NOT_FOUND", messageDescription: "Tenant not found." }, { status: 404 });
  }

  let rawDisc: Record<string, unknown> = {};
  let primaryHeaders: Headers | undefined;
  let fido2Accessible = false;
  let fido2Warning: string | undefined;
  let fido2RelyingParties: Fido2RelyingParty[] = [];

  await Promise.all([
    (async () => {
      const docs = sandbox ? sandboxDiscovery() : await fetchBothDiscoveryDocs(tenant.tenantUrl).catch(() => ({ oauth2: undefined, legacy: undefined }));
      rawDisc = docs.oauth2 ?? docs.legacy ?? {};
    })(),
    (async () => {
      try {
        const res = await verifyApiRequest<Record<string, unknown>>(tenantId, FIDO2_RPS);
        primaryHeaders = res.headers;
        const list = (res.data?.relyingparties as Record<string, unknown>[] | undefined) ?? [];
        fido2RelyingParties = list.map((rp, idx) => ({
          id: String(rp.id ?? `rp-${idx}`),
          rpId: String(rp.rpId ?? ""),
          name: String(rp.name ?? rp.rpId ?? `Relying party ${idx + 1}`),
          origins: Array.isArray(rp.origins) ? (rp.origins as unknown[]).map(String) : [],
          enabled: typeof rp.enabled === "boolean" ? rp.enabled : undefined,
          attestationTypes: Array.isArray(rp.allowedAttestationTypes) ? (rp.allowedAttestationTypes as unknown[]).map(String) : [],
          credProtect: typeof rp.attestationCredProtect === "string" ? rp.attestationCredProtect : undefined,
          metadataEnforced: typeof (rp.metadataConfig as Record<string, unknown> | undefined)?.enforcement === "boolean" ? Boolean((rp.metadataConfig as Record<string, unknown>).enforcement) : undefined,
        }));
        fido2Accessible = true;
      } catch (err) {
        const e = err as { status?: number; messageDescription?: string };
        fido2Warning = e.status === 403 ? "The API client needs readMFAMethods (or manageMFAMethods) to read FIDO2 relying parties." : e.messageDescription ?? "Couldn't read FIDO2 relying parties.";
      }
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
    isDemo: sandbox,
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
        `GET /.well-known/openid-configuration + ${FIDO2_RPS}`,
        primaryHeaders
      ),
    }
  );
}
