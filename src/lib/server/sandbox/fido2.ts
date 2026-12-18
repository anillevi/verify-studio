/**
 * Practice-tenant FIDO2 relying parties: GET /config/v2.0/factors/fido2/relyingparties
 * (IBM "Retrieve the list of relying party configurations", reference list_4; entitlements
 * manageMFAMethods or readMFAMethods). Fields are FidoRelyingPartyConfig_2.0. A live tenant
 * (2026-12-18) returned {relyingparties, count, limit, page, total} with these keys.
 */
import { DEMO_TENANT_HOST as HOST, DEMO_TENANT_URL } from "@/lib/server/sandbox/urls";

export const SANDBOX_RELYING_PARTIES = [
  {
    id: "rp-demo-default",
    rpId: HOST,
    name: "Acme Cloud Verify Passkeys",
    origins: [DEMO_TENANT_URL, "https://portal.acme-corp.com"],
    enabled: true,
    webAuthn: true,
    allowedAttestationFormats: ["none", "packed", "tpm", "android-key", "android-safetynet", "fido-u2f", "apple"],
    allowedAttestationTypes: ["SELF", "BASIC", "NONE", "ATTCA", "ANONCA"],
    attestationCredProtect: "userVerificationOptional",
    metadataConfig: { enforcement: false, includeAll: true, includedMetadata: [], includedMetadataServices: [] },
    pubKeyCredParams: [
      { type: "public-key", alg: -7 },
      { type: "public-key", alg: -257 },
    ],
  },
  {
    id: "rp-demo-admin",
    rpId: "admin.acme-corp.com",
    name: "Hardware Security Key Admin RP",
    origins: ["https://admin.acme-corp.com"],
    enabled: true,
    webAuthn: true,
    allowedAttestationFormats: ["packed", "fido-u2f"],
    allowedAttestationTypes: ["BASIC", "ATTCA"],
    attestationCredProtect: "userVerificationRequired",
    metadataConfig: { enforcement: true, includeAll: true, includedMetadata: [], includedMetadataServices: [] },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
  },
];

export function fido2RelyingPartiesResponse() {
  const n = SANDBOX_RELYING_PARTIES.length;
  return { relyingparties: SANDBOX_RELYING_PARTIES, count: n, limit: 200, page: 1, total: n };
}
