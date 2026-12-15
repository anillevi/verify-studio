import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import {
  getDemoDirectoryStore,
  normalizeScimUser,
  type MfaFactorRecord,
} from "@/lib/server/verify-scim";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

function normalizeFactor(raw: Record<string, unknown>, idx: number): MfaFactorRecord {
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
    label:
      typeof raw.nickname === "string" && raw.nickname.trim()
        ? raw.nickname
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

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const userId = searchParams.get("userId")?.trim();
  const isDemo = searchParams.get("demoMode") === "true" || tenantId === "__demo__";

  if (!userId) {
    return NextResponse.json(
      { messageId: "MISSING_USER_ID", messageDescription: "Missing userId parameter." },
      { status: 400 }
    );
  }

  if (isDemo || !tenantId) {
    const store = getDemoDirectoryStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) {
      return NextResponse.json(
        { messageId: "USER_NOT_FOUND", messageDescription: "Demo user not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({
      user,
      factors: store.factorsByUser[userId] ?? [],
      factorsAccessible: true,
      isDemo: true,
    });
  }

  let primaryHeaders: Headers | undefined;
  let user = null;
  let factors: MfaFactorRecord[] = [];
  let factorsAccessible = false;
  let factorsWarning: string | undefined;

  try {
    const uRes = await verifyApiRequest<Record<string, unknown>>(
      tenantId,
      `/v2.0/Users/${encodeURIComponent(userId)}`,
      { headers: { Accept: "application/scim+json" } }
    );
    primaryHeaders = uRes.headers;
    user = normalizeScimUser(uRes.data);
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "USER_FETCH_ERROR",
        messageDescription:
          apiErr?.messageDescription ?? "Unable to fetch user profile from IBM Verify.",
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders(
          `GET /v2.0/Users/${userId}`,
          apiErr?.upstreamHeaders
        ),
      }
    );
  }

  try {
    const searchParam = encodeURIComponent(`userId="${userId}"`);
    const fRes = await verifyApiRequest<Record<string, unknown>>(
      tenantId,
      `/v2.0/factors?search=${searchParam}`
    );
    primaryHeaders = fRes.headers;
    const rawList =
      (fRes.data?.factors as Record<string, unknown>[] | undefined) ??
      (Array.isArray(fRes.data) ? (fRes.data as unknown as Record<string, unknown>[]) : []);
    factors = rawList.map((f, i) => normalizeFactor(f, i));
    factorsAccessible = true;
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    factorsAccessible = false;
    factorsWarning =
      apiErr?.messageDescription ??
      "Requires Read/Manage authenticators entitlement on your Verify API client.";
  }

  return NextResponse.json(
    {
      user,
      factors,
      factorsAccessible,
      factorsWarning,
      isDemo: false,
    },
    {
      headers: buildVerifyProxyResponseHeaders(
        `GET /v2.0/factors?search=userId="${userId}"`,
        primaryHeaders
      ),
    }
  );
}
