import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import {
  getDemoDirectoryStore,
  normalizeScimUser,
  type DirectoryOAuthGrant,
  type MfaFactorRecord,
  type UserAuthActivityRecord,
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
    smsotp: "SMS OTP",
    emailotp: "Email OTP",
    fido2: "Passkey / FIDO2",
    signature: "IBM Verify Mobile Push",
    questions: "Knowledge Questions",
    other: rawType || "MFA Factor",
  };

  return {
    id: String(raw.id ?? `fac-${idx}`),
    type,
    label:
      typeof raw.nickname === "string" && raw.nickname.trim()
        ? raw.nickname
        : labelMap[type],
    target:
      typeof attrs.phoneNumber === "string"
        ? attrs.phoneNumber
        : typeof attrs.emailAddress === "string"
          ? attrs.emailAddress
          : typeof attrs.deviceName === "string"
            ? attrs.deviceName
            : undefined,
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : true,
    validated: raw.validated !== undefined ? Boolean(raw.validated) : true,
    created: typeof raw.created === "string" ? raw.created : undefined,
    lastUsed:
      typeof raw.lastValidation === "string"
        ? raw.lastValidation
        : typeof raw.updated === "string"
          ? raw.updated
          : undefined,
    rawType,
  };
}

function buildDemoAuthActivity(userId: string): UserAuthActivityRecord[] {
  const now = Date.now();
  if (userId === "demo-u-marcus") {
    return [
      {
        id: "demo-evt-m1",
        timeMs: now - 15 * 60_000,
        timestampIso: new Date(now - 15 * 60_000).toISOString(),
        type: "authentication",
        subtype: "mfa_totp",
        result: "failure",
        applicationName: "Partner Portal SPA (React + Vite)",
        ip: "198.51.100.24",
        location: "San Francisco, US",
        cause: "CSIAQ0153E Maximum failed TOTP attempts reached; account locked.",
        correlationId: "CORR_ID-DEMO-MARCUS-001",
      },
      {
        id: "demo-evt-m2",
        timeMs: now - 16 * 60_000,
        timestampIso: new Date(now - 16 * 60_000).toISOString(),
        type: "authentication",
        subtype: "password",
        result: "success",
        applicationName: "Partner Portal SPA (React + Vite)",
        ip: "198.51.100.24",
        location: "San Francisco, US",
        correlationId: "CORR_ID-DEMO-MARCUS-000",
      },
    ];
  }
  return [
    {
      id: "demo-evt-1",
      timeMs: now - 28 * 60_000,
      timestampIso: new Date(now - 28 * 60_000).toISOString(),
      type: "sso",
      subtype: "oidc_authorize",
      result: "success",
      applicationName: "Partner Portal SPA (React + Vite)",
      ip: "203.0.113.42",
      location: "Austin, US",
      correlationId: "CORR_ID-DEMO-USER-101",
    },
    {
      id: "demo-evt-2",
      timeMs: now - 29 * 60_000,
      timestampIso: new Date(now - 29 * 60_000).toISOString(),
      type: "authentication",
      subtype: "fido2_passkey",
      result: "success",
      applicationName: "IBM Security Verify",
      ip: "203.0.113.42",
      location: "Austin, US",
      correlationId: "CORR_ID-DEMO-USER-100",
    },
    {
      id: "demo-evt-3",
      timeMs: now - 18 * 60 * 60_000,
      timestampIso: new Date(now - 18 * 60 * 60_000).toISOString(),
      type: "sso",
      subtype: "oidc_token",
      result: "success",
      applicationName: "Internal Ops Console (Next.js)",
      ip: "203.0.113.42",
      location: "Austin, US",
      correlationId: "CORR_ID-DEMO-USER-099",
    },
  ];
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const isDemo = searchParams.get("demoMode") === "true" || tenantId === "__demo__";

  if (isDemo || !tenantId) {
    const store = getDemoDirectoryStore();
    const user = store.users.find((u) => u.id === id);
    if (!user) {
      return NextResponse.json(
        { messageId: "USER_NOT_FOUND", messageDescription: "Demo user not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({
      user,
      grants: store.grantsByUser[id] ?? [],
      grantsAccessible: true,
      factors: store.factorsByUser[id] ?? [],
      factorsAccessible: true,
      authActivity: buildDemoAuthActivity(id),
      activityAccessible: true,
      isDemo: true,
    });
  }

  let primaryHeaders: Headers | undefined;
  let userDetail: ReturnType<typeof normalizeScimUser> | null = null;

  try {
    const res = await verifyApiRequest<Record<string, unknown>>(
      tenantId,
      `/v2.0/Users/${encodeURIComponent(id)}`,
      { headers: { Accept: "application/scim+json" } }
    );
    primaryHeaders = res.headers;
    userDetail = normalizeScimUser(res.data);
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "USER_FETCH_ERROR",
        messageDescription:
          apiErr?.messageDescription ?? `Unable to fetch user ${id} from IBM Verify.`,
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders(
          `GET /v2.0/Users/${id}`,
          apiErr?.upstreamHeaders
        ),
      }
    );
  }

  // Build lowercase match set for filtering Verify audit events for this user
  const userIdentifiers = new Set(
    [
      userDetail.id,
      userDetail.userName,
      userDetail.unqualifiedUserName,
      userDetail.email,
      ...(userDetail.emails?.map((e) => e.value) ?? []),
    ]
      .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      .map((s) => s.trim().toLowerCase())
  );

  let grants: DirectoryOAuthGrant[] = [];
  let grantsAccessible = false;
  let grantsWarning: string | undefined;

  let factors: MfaFactorRecord[] = [];
  let factorsAccessible = false;
  let factorsWarning: string | undefined;

  let authActivity: UserAuthActivityRecord[] = [];
  let activityAccessible = false;
  let activityWarning: string | undefined;

  await Promise.all([
    // 1. Active OAuth Grants (best-effort)
    (async () => {
      try {
        const gRes = await verifyApiRequest<Record<string, unknown>>(
          tenantId,
          `/v1.0/endpoint/default/grants?search=${encodeURIComponent(`userId="${id}"`)}`
        );
        const rawGrants =
          (gRes.data?.grants as Record<string, unknown>[] | undefined) ??
          ((gRes.data?._embedded as Record<string, unknown> | undefined)?.grants as
            | Record<string, unknown>[]
            | undefined) ??
          (Array.isArray(gRes.data) ? (gRes.data as unknown as Record<string, unknown>[]) : []);
        grants = rawGrants.map((g, gi) => ({
          id: String(g.id ?? g.grantId ?? `grant-${gi}`),
          clientId: String(g.clientId ?? g.client_id ?? "unknown"),
          applicationName:
            typeof g.applicationName === "string"
              ? g.applicationName
              : typeof g.clientName === "string"
                ? g.clientName
                : undefined,
          grantType: typeof g.grantType === "string" ? g.grantType : undefined,
          scopes: Array.isArray(g.scopes)
            ? (g.scopes as string[]).map(String)
            : typeof g.scope === "string"
              ? g.scope.split(/\s+/).filter(Boolean)
              : [],
          created: typeof g.created === "string" ? g.created : undefined,
          expires: typeof g.expires === "string" ? g.expires : undefined,
          state: typeof g.state === "string" ? g.state : "ACTIVE",
        }));
        grantsAccessible = true;
      } catch (err) {
        const apiErr = err as VerifyApiErrorPayload;
        grantsAccessible = false;
        grantsWarning =
          apiErr?.messageDescription ??
          "Requires Read/Manage OIDC Grants entitlement to inspect active OAuth sessions.";
      }
    })(),

    // 2. Enrolled MFA Factors (read-only)
    (async () => {
      try {
        const fRes = await verifyApiRequest<Record<string, unknown>>(
          tenantId,
          `/v2.0/factors?search=${encodeURIComponent(`userId="${id}"`)}`
        );
        const rawFactors =
          (fRes.data?.factors as Record<string, unknown>[] | undefined) ??
          (Array.isArray(fRes.data) ? (fRes.data as unknown as Record<string, unknown>[]) : []);
        factors = rawFactors.map((f, fi) => normalizeFactor(f, fi));
        factorsAccessible = true;
      } catch (err) {
        const apiErr = err as VerifyApiErrorPayload;
        factorsAccessible = false;
        factorsWarning =
          apiErr?.messageDescription ??
          "Requires Read authenticators entitlement to inspect enrolled MFA factors.";
      }
    })(),

    // 3. Recent 7-Day Authentication & Audit Activity (GET /v1.0/events)
    (async () => {
      try {
        const toMs = Date.now();
        const fromMs = toMs - 7 * 24 * 60 * 60 * 1000;
        const eRes = await verifyApiRequest<Record<string, unknown>>(
          tenantId,
          `/v1.0/events?from=${fromMs}&to=${toMs}&size=150&sort_order=desc`
        );
        const responseObj =
          (eRes.data?.response as Record<string, unknown> | undefined) ?? eRes.data;
        const eventsContainer =
          (responseObj?.events as Record<string, unknown> | undefined) ?? {};
        const rawEvents: Record<string, unknown>[] = Array.isArray(eventsContainer.events)
          ? (eventsContainer.events as Record<string, unknown>[])
          : Array.isArray(responseObj?.events)
            ? (responseObj.events as Record<string, unknown>[])
            : [];

        const matched: UserAuthActivityRecord[] = [];
        for (let i = 0; i < rawEvents.length; i++) {
          const ev = rawEvents[i];
          const dataObj = (ev.data as Record<string, unknown> | undefined) ?? {};
          const geo = (ev.geoip as Record<string, unknown> | undefined) ?? {};

          const candidateActors = [
            dataObj.username,
            dataObj.performedby_username,
            dataObj.target_username,
            dataObj.userid,
            dataObj.performedby,
            dataObj.subject,
          ]
            .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
            .map((v) => v.trim().toLowerCase());

          const isMatch = candidateActors.some((actor) => {
            if (userIdentifiers.has(actor)) return true;
            for (const uid of userIdentifiers) {
              if (uid.length >= 4 && (actor.includes(uid) || uid.includes(actor))) {
                return true;
              }
            }
            return false;
          });

          if (!isMatch) continue;

          const timeNum = Number(ev.time ?? Date.now());
          const timeMs = Number.isFinite(timeNum) ? timeNum : Date.now();
          const rawResult = String(
            dataObj.result ?? dataObj.status ?? ev.result ?? ""
          ).toLowerCase();
          const result: UserAuthActivityRecord["result"] =
            rawResult.includes("fail") ||
            rawResult.includes("deny") ||
            rawResult.includes("error")
              ? "failure"
              : rawResult.includes("succ") || rawResult.includes("allow")
                ? "success"
                : "info";

          const city = typeof geo.city_name === "string" ? geo.city_name : "";
          const country =
            typeof geo.country_iso_code === "string"
              ? geo.country_iso_code
              : typeof geo.country_name === "string"
                ? geo.country_name
                : "";
          const location = city && country ? `${city}, ${country}` : country || city || undefined;

          matched.push({
            id: String(ev.id ?? ev._id ?? `evt-${i}`),
            timeMs,
            timestampIso: new Date(timeMs).toISOString(),
            type: String(ev.type ?? ev.event_type ?? "event"),
            subtype:
              typeof ev.subtype === "string"
                ? ev.subtype
                : typeof dataObj.action === "string"
                  ? dataObj.action
                  : typeof dataObj.subtype === "string"
                    ? dataObj.subtype
                    : undefined,
            result,
            applicationName:
              typeof dataObj.applicationname === "string"
                ? dataObj.applicationname
                : typeof dataObj.app_name === "string"
                  ? dataObj.app_name
                  : undefined,
            ip:
              typeof geo.ip === "string"
                ? geo.ip
                : typeof dataObj.origin === "string"
                  ? dataObj.origin
                  : undefined,
            location,
            cause:
              typeof dataObj.cause === "string"
                ? dataObj.cause
                : typeof dataObj.reason === "string"
                  ? dataObj.reason
                  : typeof dataObj.messageDescription === "string"
                    ? dataObj.messageDescription
                    : undefined,
            correlationId:
              typeof dataObj.correlationid === "string"
                ? dataObj.correlationid
                : typeof dataObj.correlationId === "string"
                  ? dataObj.correlationId
                  : undefined,
          });
        }

        authActivity = matched.slice(0, 40);
        activityAccessible = true;
      } catch (err) {
        const apiErr = err as VerifyApiErrorPayload;
        activityAccessible = false;
        activityWarning =
          apiErr?.messageDescription ??
          "Requires Read reports (readReports) entitlement to view user authentication activity.";
      }
    })(),
  ]);

  return NextResponse.json(
    {
      user: userDetail,
      grants,
      grantsAccessible,
      grantsWarning,
      factors,
      factorsAccessible,
      factorsWarning,
      authActivity,
      activityAccessible,
      activityWarning,
      isDemo: false,
    },
    {
      headers: buildVerifyProxyResponseHeaders(
        `GET /v2.0/Users/${id} + /factors + /events + /grants`,
        primaryHeaders
      ),
    }
  );
}
