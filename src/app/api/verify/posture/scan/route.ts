import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { DEMO_TENANT_URL, getDemoApplications } from "@/lib/server/demo-crypto";
import {
  runPostureAudit,
  type AuditedAppRecord,
} from "@/lib/posture-auditor";

export const dynamic = "force-dynamic";

function isTruthyFlag(val: unknown): boolean {
  return val === true || val === "true" || val === 1;
}

function extractAppId(raw: Record<string, unknown>, fallbackIndex: number): string {
  if (typeof raw._id === "string" && raw._id.trim()) return raw._id.trim();
  if (typeof raw.id === "string" && raw.id.trim()) return raw.id.trim();
  const links = raw._links as Record<string, unknown> | undefined;
  const selfLink = links?.self as Record<string, unknown> | undefined;
  if (typeof selfLink?.href === "string") {
    const seg = selfLink.href.split("?")[0].split("/").filter(Boolean).pop();
    if (seg) return seg;
  }
  return `app-${fallbackIndex}`;
}

function toAuditedApp(raw: Record<string, unknown>, idx: number): AuditedAppRecord {
  const providers = (raw.providers as Record<string, unknown> | undefined) ?? {};
  const sso = (providers.sso as Record<string, unknown> | undefined) ?? {};
  const oidc = providers.oidc as Record<string, unknown> | undefined;
  const saml = providers.saml as Record<string, unknown> | undefined;
  const oidcProps = (oidc?.properties as Record<string, unknown> | undefined) ?? {};
  const samlProps = (saml?.properties as Record<string, unknown> | undefined) ?? {};
  const entitlement = (raw.entitlement as Record<string, unknown> | undefined) ?? {};
  const tokenCfg = (oidc?.token as Record<string, unknown> | undefined) ?? {};

  const ssoOpt = String(sso.userOptions ?? sso.signOnMethod ?? "").toLowerCase();
  let protocol: "oidc" | "saml" | "other" = "other";
  if (ssoOpt.includes("oidc") || oidc) protocol = "oidc";
  else if (ssoOpt.includes("saml") || saml) protocol = "saml";

  const grantTypes: string[] = [];
  const gtObj = oidcProps.grantTypes as Record<string, unknown> | undefined;
  if (gtObj) {
    if (isTruthyFlag(gtObj.authorizationCode)) grantTypes.push("authorization_code");
    if (isTruthyFlag(gtObj.clientCredentials)) grantTypes.push("client_credentials");
    if (isTruthyFlag(gtObj.ropc)) grantTypes.push("password");
    if (isTruthyFlag(gtObj.deviceFlow)) grantTypes.push("device_code");
    if (isTruthyFlag(gtObj.implicit)) grantTypes.push("implicit");
    if (isTruthyFlag(gtObj.jwtBearer)) grantTypes.push("jwt_bearer");
  }
  if (isTruthyFlag(oidcProps.generateRefreshToken)) grantTypes.push("refresh_token");

  const accessTokenExpiry =
    typeof tokenCfg.accessTokenExpiry === "number"
      ? tokenCfg.accessTokenExpiry
      : typeof oidcProps.accessTokenExpiry === "number"
        ? oidcProps.accessTokenExpiry
        : undefined;
  const refreshTokenExpiry =
    typeof tokenCfg.refreshTokenExpiry === "number"
      ? tokenCfg.refreshTokenExpiry
      : typeof oidcProps.refreshTokenExpiry === "number"
        ? oidcProps.refreshTokenExpiry
        : undefined;

  return {
    id: extractAppId(raw, idx),
    name: String(raw.name ?? "Unnamed Application"),
    protocol,
    enabled: raw.applicationState !== undefined ? isTruthyFlag(raw.applicationState) : true,
    clientId: typeof oidcProps.clientId === "string" ? oidcProps.clientId : undefined,
    isPublicClient: isTruthyFlag(oidcProps.doNotGenerateClientSecret),
    requirePkce:
      isTruthyFlag(oidcProps.requirePkceVerification) ||
      isTruthyFlag(oidc?.requirePkceVerification),
    grantTypes,
    redirectUris: Array.isArray(oidcProps.redirectUris)
      ? (oidcProps.redirectUris as string[])
      : [],
    accessTokenExpiry,
    refreshTokenExpiry,
    entitlementType:
      typeof entitlement.accessType === "string" ? entitlement.accessType : undefined,
    acsUrl:
      typeof samlProps.assertionConsumerServiceUrl === "string"
        ? samlProps.assertionConsumerServiceUrl
        : undefined,
    signAssertion:
      samlProps.signAssertion !== undefined
        ? isTruthyFlag(samlProps.signAssertion)
        : true,
    signResponse:
      samlProps.signResponse !== undefined
        ? isTruthyFlag(samlProps.signResponse)
        : false,
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const demoMode = searchParams.get("demoMode") === "true" || tenantId === "__demo__";

  if (demoMode) {
    const demoApps: AuditedAppRecord[] = [
      ...getDemoApplications().map((a) => ({
        id: a.id,
        name: a.name,
        protocol: a.protocol,
        enabled: a.applicationState ?? true,
        clientId: a.clientId,
        requirePkce: a.requirePkce,
        grantTypes: a.grantTypes ?? [],
        redirectUris: a.redirectUris ?? [],
        accessTokenExpiry: 3600,
        entitlementType: a.entitlementType,
        acsUrl: a.acsUrl,
        signAssertion: true,
        signResponse: false,
      })),
      {
        id: "demo-legacy-ropc",
        name: "Legacy Mobile ROPC Client",
        protocol: "oidc",
        enabled: true,
        clientId: "demo-ropc-9981",
        requirePkce: false,
        grantTypes: ["password", "authorization_code"],
        redirectUris: ["http://legacy-app.acme.internal/callback"],
        accessTokenExpiry: 14400,
        entitlementType: "default_entitlement_all",
      },
    ];

    const report = runPostureAudit({
      tenantLabel: "Demo Tenant (demo.verify.ibm.com)",
      tenantUrl: DEMO_TENANT_URL,
      environment: "Dev",
      isDemo: true,
      apps: demoApps,
      apiClients: [
        {
          id: "demo-apic-1",
          clientName: "CI/CD Super Admin Automation",
          description: "Legacy Jenkins pipeline client",
          enabled: true,
          entitlements: [
            "manageAPIClients",
            "manageUsers",
            "manageApplications",
            "manageGroups",
            "manageIdentitySources",
            "readReports",
          ],
          ipFilterCount: 0,
        },
        {
          id: "demo-apic-2",
          clientName: "Splunk SIEM Audit Reader",
          description: "Read-only event ingestion",
          enabled: true,
          entitlements: ["readReports"],
          ipFilterCount: 2,
        },
      ],
      accessPoliciesCount: 2,
      accessPoliciesAccessible: true,
      recentEventsTotal: 28,
      recentEventsFailures: 4,
      eventsAccessible: true,
      apiClientsAccessible: true,
    });

    return NextResponse.json({ report });
  }

  if (!tenantId) {
    return NextResponse.json(
      {
        messageId: "MISSING_TENANT",
        messageDescription: "Select a Verify tenant or enable Demo Mode to run a posture scan.",
      },
      { status: 400 }
    );
  }

  const tenant = await getTenantWithSecret(tenantId);
  if (!tenant) {
    return NextResponse.json(
      { messageId: "TENANT_NOT_FOUND", messageDescription: "Selected tenant was not found." },
      { status: 404 }
    );
  }

  let primaryHeaders: Headers | undefined;
  let apps: AuditedAppRecord[] = [];
  let apiClients: {
    id: string;
    clientName: string;
    description?: string;
    enabled: boolean;
    entitlements: string[];
    ipFilterCount: number;
    created?: string;
  }[] = [];
  let apiClientsAccessible = false;
  let accessPoliciesCount = 0;
  let accessPoliciesAccessible = false;
  let recentEventsTotal = 0;
  let recentEventsFailures = 0;
  let eventsAccessible = false;

  await Promise.all([
    // 1. Hydrated Applications
    (async () => {
      try {
        const res = await verifyApiRequest<{
          _embedded?: { applications?: Record<string, unknown>[] };
          applications?: Record<string, unknown>[];
        }>(tenantId, "/v1.0/applications?limit=100");
        primaryHeaders = res.headers;
        const rawList = res.data?._embedded?.applications ?? res.data?.applications ?? [];
        const hydrated = await Promise.all(
          rawList.map(async (raw, idx) => {
            const appId = extractAppId(raw, idx);
            if (idx < 30 && appId && !appId.startsWith("app-")) {
              try {
                const det = await verifyApiRequest<Record<string, unknown>>(
                  tenantId,
                  `/v1.0/applications/${encodeURIComponent(appId)}`
                );
                if (det.data) return { ...raw, ...det.data, id: appId };
              } catch {
                // fallback
              }
            }
            return raw;
          })
        );
        apps = hydrated.map((r, i) => toAuditedApp(r, i));
      } catch {
        // leave empty
      }
    })(),

    // 2. API Clients (NHI)
    (async () => {
      try {
        const res = await verifyApiRequest<Record<string, unknown>>(
          tenantId,
          "/v1.0/apiclients"
        );
        if (!primaryHeaders) primaryHeaders = res.headers;
        const rawList =
          (res.data?.apiClients as Record<string, unknown>[] | undefined) ??
          ((res.data?._embedded as Record<string, unknown> | undefined)?.apiClients as
            | Record<string, unknown>[]
            | undefined) ??
          (Array.isArray(res.data) ? (res.data as unknown as Record<string, unknown>[]) : []);
        apiClients = rawList.map((c, idx) => {
          const ipFilterOp = c.ipFilterOp as Record<string, unknown> | undefined;
          const filters = ipFilterOp?.ipFilters ?? c.ipFilters;
          return {
            id: String(c.id ?? c.clientId ?? `apic-${idx}`),
            clientName: String(c.clientName ?? c.name ?? `API Client ${idx + 1}`),
            description: typeof c.description === "string" ? c.description : undefined,
            enabled: c.enabled !== undefined ? Boolean(c.enabled) : true,
            entitlements: Array.isArray(c.entitlements)
              ? (c.entitlements as string[]).map(String)
              : [],
            ipFilterCount: Array.isArray(filters) ? filters.length : 0,
            created: typeof c.created === "string" ? c.created : undefined,
          };
        });
        apiClientsAccessible = true;
      } catch {
        apiClientsAccessible = false;
      }
    })(),

    // 3. Access Policies
    (async () => {
      for (const ep of ["/v5.0/policyvault/accesspolicy", "/v2.0/policy/access", "/v1.0/policy/access"]) {
        try {
          const res = await verifyApiRequest<Record<string, unknown>>(tenantId, ep);
          if (!primaryHeaders) primaryHeaders = res.headers;
          const rawList =
            (res.data?.policies as unknown[] | undefined) ??
            ((res.data?._embedded as Record<string, unknown> | undefined)?.policies as
              | unknown[]
              | undefined) ??
            (Array.isArray(res.data) ? res.data : []);
          accessPoliciesCount = rawList.length;
          accessPoliciesAccessible = true;
          return;
        } catch {
          // try fallback
        }
      }
    })(),

    // 4. Recent 24h Audit Events
    (async () => {
      try {
        const to = Date.now();
        const from = to - 24 * 60 * 60 * 1000;
        const res = await verifyApiRequest<Record<string, unknown>>(
          tenantId,
          `/v1.0/events?from=${from}&to=${to}&size=100&sort_order=desc`
        );
        if (!primaryHeaders) primaryHeaders = res.headers;
        const responseObj = (res.data?.response as Record<string, unknown> | undefined) ?? res.data;
        const eventsContainer =
          (responseObj?.events as Record<string, unknown> | undefined) ?? {};
        const rawEvents: Record<string, unknown>[] = Array.isArray(eventsContainer.events)
          ? (eventsContainer.events as Record<string, unknown>[])
          : Array.isArray(responseObj?.events)
            ? (responseObj.events as Record<string, unknown>[])
            : [];
        recentEventsTotal = rawEvents.length;
        recentEventsFailures = rawEvents.filter((ev) => {
          const dataObj = (ev.data as Record<string, unknown> | undefined) ?? ev;
          const resultStr = String(dataObj.result ?? ev.result ?? "").toLowerCase();
          return resultStr.includes("fail") || resultStr.includes("deny") || resultStr.includes("error");
        }).length;
        eventsAccessible = true;
      } catch {
        eventsAccessible = false;
      }
    })(),
  ]);

  const report = runPostureAudit({
    tenantLabel: `${tenant.label} (${tenant.environment})`,
    tenantUrl: tenant.tenantUrl,
    environment: tenant.environment,
    isDemo: false,
    apps,
    apiClients,
    accessPoliciesCount,
    accessPoliciesAccessible,
    recentEventsTotal,
    recentEventsFailures,
    eventsAccessible,
    apiClientsAccessible,
  });

  return NextResponse.json(
    { report },
    {
      headers: buildVerifyProxyResponseHeaders(
        "GET /v1.0/applications + /apiclients + /policy + /events (Posture Scan)",
        primaryHeaders
      ),
    }
  );
}
