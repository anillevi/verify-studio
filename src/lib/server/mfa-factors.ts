/**
 * Load a user and their authenticator enrolments (GET /v2.0/Users/{id} and
 * GET /v2.0/factors?search=userId="…"). Shared by the factors and actions routes.
 */
import { verifyApiRequest } from "@/lib/server/verify-client";
import { normalizeScimUser, type DirectoryUserSummary, type MfaFactorRecord } from "@/lib/server/verify-scim";
import type { VerifyApiErrorPayload } from "@/lib/types";

export function normalizeFactor(raw: Record<string, unknown>, idx: number): MfaFactorRecord {
  const rawType = String(raw.type ?? raw.methodType ?? "other").toLowerCase();
  let type: MfaFactorRecord["type"] = "other";
  if (rawType.includes("totp")) type = "totp";
  else if (rawType.includes("sms")) type = "smsotp";
  else if (rawType.includes("email")) type = "emailotp";
  else if (rawType.includes("fido")) type = "fido2";
  else if (rawType.includes("sig") || rawType.includes("verify") || rawType.includes("push"))
    type = "signature";
  else if (rawType.includes("question") || rawType.includes("kba")) type = "questions";

  const attrs = (raw.attributes as Record<string, unknown> | undefined) ?? {};
  const labelMap: Record<MfaFactorRecord["type"], string> = {
    totp: "Authenticator App (TOTP)",
    smsotp: "SMS One-Time Passcode",
    emailotp: "Email One-Time Passcode",
    fido2: "Passkey / FIDO2 Security Key",
    signature: "IBM Verify Mobile Push / Signature",
    questions: "Knowledge Questions",
    other: rawType || "MFA Factor",
  };

  const target =
    typeof attrs.phoneNumber === "string"
      ? attrs.phoneNumber
      : typeof attrs.emailAddress === "string"
        ? attrs.emailAddress
        : typeof attrs.nickname === "string"
          ? attrs.nickname
          : typeof raw.nickname === "string"
            ? raw.nickname
            : typeof attrs.deviceName === "string"
              ? attrs.deviceName
              : undefined;

  return {
    id: String(raw.id ?? `fac-${idx}`),
    type,
    // TOTP enrollments carry the authenticator's account name (documented: attributes.accountName).
    label:
      typeof raw.nickname === "string" && raw.nickname.trim()
        ? raw.nickname
        : type === "totp" && typeof attrs.accountName === "string" && attrs.accountName.trim()
          ? `${attrs.accountName} (TOTP)`
          : labelMap[type],
    target,
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : true,
    validated: raw.validated !== undefined ? Boolean(raw.validated) : true,
    created: typeof raw.created === "string" ? raw.created : undefined,
    lastUsed:
      typeof raw.lastValidation === "string"
        ? raw.lastValidation
        : typeof raw.updated === "string"
          ? raw.updated
          : undefined,
    attempts: typeof raw.attempts === "number" ? raw.attempts : undefined,
    rawType,
  };
}

export interface CallerFactors {
  user: DirectoryUserSummary;
  factors: MfaFactorRecord[];
  factorsAccessible: boolean;
  factorsWarning?: string;
  headers?: Headers;
}

/** Throws the Verify error payload if the user can't be read. */
export async function loadCallerFactors(tenantId: string, userId: string): Promise<CallerFactors> {
  const uRes = await verifyApiRequest<Record<string, unknown>>(tenantId, `/v2.0/Users/${encodeURIComponent(userId)}`, {
    headers: { Accept: "application/scim+json" },
  });
  const user = normalizeScimUser(uRes.data);
  try {
    const search = encodeURIComponent(`userId="${userId}"`);
    const fRes = await verifyApiRequest<Record<string, unknown>>(tenantId, `/v2.0/factors?search=${search}`);
    const rawList =
      (fRes.data?.factors as Record<string, unknown>[] | undefined) ??
      (Array.isArray(fRes.data) ? (fRes.data as unknown as Record<string, unknown>[]) : []);
    return { user, factors: rawList.map((f, i) => normalizeFactor(f, i)), factorsAccessible: true, headers: fRes.headers };
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return {
      user,
      factors: [],
      factorsAccessible: false,
      factorsWarning: apiErr?.messageDescription ?? "Requires the readEnrollMFAMethodAnyUser entitlement on your API client.",
      headers: uRes.headers,
    };
  }
}
