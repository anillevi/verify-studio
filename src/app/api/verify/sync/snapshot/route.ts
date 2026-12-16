import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import {
  DEMO_DIRECTORY_ATTRIBUTES,
  DEMO_TENANT_URL,
  getDemoApplications,
} from "@/lib/server/demo-crypto";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import type {
  SyncAccessPolicyRecord,
  SyncApiClientRecord,
  SyncResourceFetchStatus,
  SyncResourceKind,
  TenantConfigSnapshot,
} from "@/lib/verify-sync";
import type {
  VerifyApiErrorPayload,
  VerifyApplicationSummary,
  VerifyDirectoryAttribute,
} from "@/lib/types";

export const dynamic = "force-dynamic";

function isTruthyFlag(val: unknown): boolean {
  return val === true || val === "true" || val === 1;
}

function extractAppId(raw: Record<string, unknown>, fallbackIndex?: number): string {
  if (typeof raw._id === "string" && raw._id.trim()) return raw._id.trim();
  if (typeof raw.id === "string" && raw.id.trim()) return raw.id.trim();
  const links = raw._links as Record<string, unknown> | undefined;
  const selfLink = links?.self as Record<string, unknown> | undefined;
  if (typeof selfLink?.href === "string") {
    const seg = selfLink.href.split("?")[0].split("/").filter(Boolean).pop();
    if (seg) return seg;
  }
  return fallbackIndex !== undefined ? `app-${fallbackIndex}` : "";
}

function mapVerifyAppRecord(
  raw: Record<string, unknown>,
  fallbackIndex?: number
): VerifyApplicationSummary {
  const providers = (raw.providers as Record<string, unknown> | undefined) ?? {};
  const sso = (providers.sso as Record<string, unknown> | undefined) ?? {};
  const oidc = providers.oidc as Record<string, unknown> | undefined;
  const saml = providers.saml as Record<string, unknown> | undefined;
  const oidcProps = (oidc?.properties as Record<string, unknown> | undefined) ?? {};
  const samlProps = (saml?.properties as Record<string, unknown> | undefined) ?? {};
  const entitlement = (raw.entitlement as Record<string, unknown> | undefined) ?? {};

  const ssoOption = String(
    sso.userOptions ?? sso.signOnMethod ?? raw.signOnMethod ?? ""
  ).toLowerCase();

  let protocol: "oidc" | "saml" | "other" = "other";
  if (
    ssoOption.includes("oidc") ||
    ssoOption.includes("openid") ||
    (oidc && (typeof oidcProps.clientId === "string" || Object.keys(oidcProps).length > 0))
  ) {
    protocol = "oidc";
  } else if (
    ssoOption.includes("saml") ||
    (saml &&
      (typeof samlProps.providerId === "string" ||
        typeof samlProps.serviceProviderId === "string" ||
        typeof samlProps.assertionConsumerServiceUrl === "string" ||
        Object.keys(samlProps).length > 0))
  ) {
    protocol = "saml";
  }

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

  return {
    id: extractAppId(raw, fallbackIndex),
    name: String(raw.name ?? "Unnamed Application"),
    companyName: typeof raw.companyName === "string" ? raw.companyName : undefined,
    description: typeof raw.description === "string" ? raw.description : undefined,
    templateId:
      raw.templateId !== undefined && raw.templateId !== null
        ? String(raw.templateId)
        : undefined,
    protocol,
    applicationState:
      raw.applicationState !== undefined ? isTruthyFlag(raw.applicationState) : true,
    clientId: typeof oidcProps.clientId === "string" ? oidcProps.clientId : undefined,
    redirectUris: Array.isArray(oidcProps.redirectUris)
      ? (oidcProps.redirectUris as string[])
      : undefined,
    grantTypes: grantTypes.length > 0 ? grantTypes : undefined,
    requirePkce:
      isTruthyFlag(oidcProps.requirePkceVerification) ||
      isTruthyFlag(oidc?.requirePkceVerification),
    providerId:
      typeof samlProps.providerId === "string"
        ? samlProps.providerId
        : typeof samlProps.serviceProviderId === "string"
          ? samlProps.serviceProviderId
          : undefined,
    acsUrl:
      typeof samlProps.assertionConsumerServiceUrl === "string"
        ? samlProps.assertionConsumerServiceUrl
        : undefined,
    entitlementType:
      typeof entitlement.accessType === "string" ? entitlement.accessType : undefined,
    createdAt: typeof raw.created === "string" ? raw.created : undefined,
  };
}

function getDemoSnapshot(variant: "demo-dev" | "demo-prod"): TenantConfigSnapshot {
  const baseApps = getDemoApplications();
  const isProdVariant = variant === "demo-prod";

  const applications: VerifyApplicationSummary[] = isProdVariant
    ? [
        ...baseApps.slice(0, 2).map((app, i) =>
          i === 0
            ? {
                ...app,
                requirePkce: false, // Intentional security drift in demo prod
                redirectUris: ["https://portal.acme-corp.com/callback"],
                entitlementType: "default_entitlement_all",
              }
            : app
        ),
        {
          id: "app-demo-legacy-prod-only",
          name: "Legacy Billing Portal (Prod Only)",
          companyName: "Acme Cloud Corp",
          protocol: "oidc",
          applicationState: true,
          clientId: "prod-only-legacy-991a",
          redirectUris: ["http://billing-legacy.internal/callback"],
          grantTypes: ["implicit", "authorization_code"],
          requirePkce: false,
          entitlementType: "default_entitlement_all",
        },
      ]
    : baseApps;

  const accessPolicies: SyncAccessPolicyRecord[] = isProdVariant
    ? [
        {
          id: "pol-1",
          name: "Require MFA for All External Logins",
          description: "Step-up to FIDO2 or Verify Push outside corporate CIDR",
          ruleCount: 3,
          defaultAction: "ACTION_MFA_ALWAYS",
          active: true,
        },
        {
          id: "pol-2",
          name: "Adaptive Risk Block Policy",
          description: "Deny high-risk Trusteer sessions",
          ruleCount: 2,
          defaultAction: "ACTION_DENY",
          active: true,
        },
      ]
    : [
        {
          id: "pol-1",
          name: "Require MFA for All External Logins",
          description: "Step-up to FIDO2 or Verify Push outside corporate CIDR",
          ruleCount: 4,
          defaultAction: "ACTION_MFA_ALWAYS",
          active: true,
        },
        {
          id: "pol-3",
          name: "Passkey-First Admin Console Policy",
          description: "Mandates phishing-resistant FIDO2 for admin roles",
          ruleCount: 2,
          defaultAction: "ACTION_MFA_ALWAYS",
          active: true,
        },
      ];

  const apiClients: SyncApiClientRecord[] = isProdVariant
    ? [
        {
          id: "apic-1",
          clientName: "Verify Studio Automation",
          enabled: true,
          entitlements: [
            "readApplications",
            "manageApplications",
            "readUsers",
            "manageUsers",
            "readReports",
            "manageAPIClients",
          ],
          ipFilterCount: 0,
        },
        {
          id: "apic-2",
          clientName: "SIEM Audit Forwarder",
          enabled: true,
          entitlements: ["readReports"],
          ipFilterCount: 2,
        },
      ]
    : [
        {
          id: "apic-1",
          clientName: "Verify Studio Automation",
          enabled: true,
          entitlements: ["readApplications", "readUsers", "readReports"],
          ipFilterCount: 1,
        },
        {
          id: "apic-2",
          clientName: "SIEM Audit Forwarder",
          enabled: true,
          entitlements: ["readReports"],
          ipFilterCount: 2,
        },
      ];

  const attributes: VerifyDirectoryAttribute[] = isProdVariant
    ? DEMO_DIRECTORY_ATTRIBUTES.slice(0, 9)
    : DEMO_DIRECTORY_ATTRIBUTES;

  return {
    schemaVersion: "1.0",
    capturedAt: new Date().toISOString(),
    sourceLabel: isProdVariant
      ? "Demo Prod Tenant (Simulated)"
      : "Demo Dev Tenant (demo.verify.ibm.com)",
    tenantUrl: isProdVariant ? "https://prod-demo.verify.ibm.com" : DEMO_TENANT_URL,
    environment: isProdVariant ? "Prod" : "Dev",
    isDemo: true,
    resourceStatus: {
      applications: { kind: "applications", ok: true, count: applications.length },
      attributes: { kind: "attributes", ok: true, count: attributes.length },
      accessPolicies: { kind: "accessPolicies", ok: true, count: accessPolicies.length },
      apiClients: { kind: "apiClients", ok: true, count: apiClients.length },
    },
    applications,
    attributes,
    accessPolicies,
    apiClients,
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const demoVariant = searchParams.get("demoVariant");

  if (
    tenantId === "__demo__" ||
    tenantId === "__demo_prod__" ||
    demoVariant === "demo-dev" ||
    demoVariant === "demo-prod"
  ) {
    const variant =
      tenantId === "__demo_prod__" || demoVariant === "demo-prod"
        ? "demo-prod"
        : "demo-dev";
    return NextResponse.json({ snapshot: getDemoSnapshot(variant) });
  }

  if (!tenantId) {
    return NextResponse.json(
      {
        messageId: "MISSING_TENANT",
        messageDescription: "Provide a tenantId to capture a Verify configuration snapshot.",
      },
      { status: 400 }
    );
  }

  const tenantMeta = await getTenantWithSecret(tenantId);
  if (!tenantMeta) {
    return NextResponse.json(
      { messageId: "TENANT_NOT_FOUND", messageDescription: "Selected tenant was not found." },
      { status: 404 }
    );
  }

  const resourceStatus: Record<SyncResourceKind, SyncResourceFetchStatus> = {
    applications: { kind: "applications", ok: false, count: 0 },
    attributes: { kind: "attributes", ok: false, count: 0 },
    accessPolicies: { kind: "accessPolicies", ok: false, count: 0 },
    apiClients: { kind: "apiClients", ok: false, count: 0 },
  };

  let primaryHeaders: Headers | undefined;
  let applications: VerifyApplicationSummary[] = [];
  let attributes: VerifyDirectoryAttribute[] = [];
  let accessPolicies: SyncAccessPolicyRecord[] = [];
  let apiClients: SyncApiClientRecord[] = [];

  // Run all 4 read-only Verify API fetches in parallel with graceful permission handling
  await Promise.all([
    // 1. Applications (+ detail hydration)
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
            if (idx < 25 && appId && !appId.startsWith("app-")) {
              try {
                const detail = await verifyApiRequest<Record<string, unknown>>(
                  tenantId,
                  `/v1.0/applications/${encodeURIComponent(appId)}`
                );
                if (detail.data && typeof detail.data === "object") {
                  return { ...raw, ...detail.data, id: appId };
                }
              } catch {
                // fallback to summary
              }
            }
            return raw;
          })
        );
        applications = hydrated.map((r, idx) => mapVerifyAppRecord(r, idx));
        resourceStatus.applications = {
          kind: "applications",
          ok: true,
          count: applications.length,
        };
      } catch (err) {
        const apiErr = err as VerifyApiErrorPayload;
        resourceStatus.applications = {
          kind: "applications",
          ok: false,
          count: 0,
          warning: apiErr?.messageDescription ?? "Unable to read /v1.0/applications",
        };
      }
    })(),

    // 2. Attributes
    (async () => {
      try {
        const res = await verifyApiRequest<unknown>(tenantId, "/v1.0/attributes");
        if (!primaryHeaders) primaryHeaders = res.headers;
        const raw = res.data;
        const list = Array.isArray(raw)
          ? raw
          : ((raw as Record<string, unknown>)?.attributes as Record<string, unknown>[]) ?? [];
        attributes = list.map((a: Record<string, unknown>, i: number) => ({
          id: String(a.id ?? a.name ?? `attr-${i}`),
          name: String(a.name ?? "attribute"),
          description: String(a.description ?? ""),
          schemaAttributeName: String(
            (a.schemaAttribute as Record<string, unknown> | undefined)?.name ??
              a.schemaAttributeName ??
              a.name ??
              ""
          ),
          scimName:
            typeof (a.schemaAttribute as Record<string, unknown> | undefined)?.scimName === "string"
              ? String((a.schemaAttribute as Record<string, unknown>).scimName)
              : undefined,
          dataType: typeof a.datatype === "string" ? a.datatype : typeof a.dataType === "string" ? a.dataType : "string",
        }));
        resourceStatus.attributes = {
          kind: "attributes",
          ok: true,
          count: attributes.length,
        };
      } catch (err) {
        const apiErr = err as VerifyApiErrorPayload;
        resourceStatus.attributes = {
          kind: "attributes",
          ok: false,
          count: 0,
          warning: apiErr?.messageDescription ?? "Unable to read /v1.0/attributes",
        };
      }
    })(),

    // 3. Access Policies (verified: /v5.0/policyvault/accesspolicy; legacy fallbacks /v2.0 & /v1.0 policy/access)
    (async () => {
      const endpoints = ["/v5.0/policyvault/accesspolicy", "/v2.0/policy/access", "/v1.0/policy/access"];
      let lastErr = "Requires Read access policies entitlement";
      for (const ep of endpoints) {
        try {
          const res = await verifyApiRequest<Record<string, unknown>>(tenantId, ep);
          if (!primaryHeaders) primaryHeaders = res.headers;
          const rawList =
            (res.data?.policies as Record<string, unknown>[] | undefined) ??
            ((res.data?._embedded as Record<string, unknown> | undefined)?.policies as
              | Record<string, unknown>[]
              | undefined) ??
            (Array.isArray(res.data) ? (res.data as unknown as Record<string, unknown>[]) : []);
          accessPolicies = rawList.map((p, idx) => ({
            id: String(p.id ?? `pol-${idx}`),
            name: String(p.name ?? `Policy ${idx + 1}`),
            description: typeof p.description === "string" ? p.description : undefined,
            ruleCount: Array.isArray(p.rules) ? p.rules.length : undefined,
            defaultAction:
              typeof (p.meta as Record<string, unknown> | undefined)?.state === "string"
                ? String((p.meta as Record<string, unknown>).state)
                : typeof p.defaultAction === "string"
                  ? p.defaultAction
                  : undefined,
            active: p.active !== undefined ? Boolean(p.active) : true,
            lastModified:
              typeof (p.meta as Record<string, unknown> | undefined)?.lastModified === "string"
                ? String((p.meta as Record<string, unknown>).lastModified)
                : undefined,
          }));
          resourceStatus.accessPolicies = {
            kind: "accessPolicies",
            ok: true,
            count: accessPolicies.length,
          };
          return;
        } catch (err) {
          const apiErr = err as VerifyApiErrorPayload;
          lastErr = apiErr?.messageDescription ?? lastErr;
        }
      }
      resourceStatus.accessPolicies = {
        kind: "accessPolicies",
        ok: false,
        count: 0,
        warning: lastErr,
      };
    })(),

    // 4. API Clients (metadata + entitlements ONLY, secrets never returned)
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
        apiClients = rawList.map((c, idx) => ({
          id: String(c.id ?? c.clientId ?? `apiclient-${idx}`),
          clientName: String(c.clientName ?? c.name ?? `API Client ${idx + 1}`),
          description: typeof c.description === "string" ? c.description : undefined,
          enabled: c.enabled !== undefined ? Boolean(c.enabled) : true,
          entitlements: Array.isArray(c.entitlements)
            ? (c.entitlements as string[]).map(String)
            : [],
          ipFilterCount: Array.isArray(
            (c.ipFilterOp as Record<string, unknown> | undefined)?.ipFilters ?? c.ipFilters
          )
            ? (
                ((c.ipFilterOp as Record<string, unknown> | undefined)?.ipFilters ??
                  c.ipFilters) as unknown[]
              ).length
            : 0,
          created: typeof c.created === "string" ? c.created : undefined,
        }));
        resourceStatus.apiClients = {
          kind: "apiClients",
          ok: true,
          count: apiClients.length,
        };
      } catch (err) {
        const apiErr = err as VerifyApiErrorPayload;
        resourceStatus.apiClients = {
          kind: "apiClients",
          ok: false,
          count: 0,
          warning: apiErr?.messageDescription ?? "Requires Read API clients entitlement",
        };
      }
    })(),
  ]);

  const snapshot: TenantConfigSnapshot = {
    schemaVersion: "1.0",
    capturedAt: new Date().toISOString(),
    sourceLabel: `${tenantMeta.label} (${tenantMeta.environment})`,
    tenantUrl: tenantMeta.tenantUrl,
    environment: tenantMeta.environment,
    isDemo: false,
    resourceStatus,
    applications,
    attributes,
    accessPolicies,
    apiClients,
  };

  return NextResponse.json(
    { snapshot },
    {
      headers: buildVerifyProxyResponseHeaders(
        "GET /v1.0/applications + /attributes + /policy + /apiclients (Sync Snapshot)",
        primaryHeaders
      ),
    }
  );
}
