import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  isSafeModeBlocked,
  safeModeBlockedPayload,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import {
  isSandboxTenantId,
  resolveTenantId,
  resolveTenantIdFromSearch,
} from "@/lib/server/sandbox/tenant";
import type {
  ProvisionedAppResult,
  VerifyApiErrorPayload,
  VerifyApplicationSummary,
} from "@/lib/types";
import { normalizeTenantUrl } from "@/lib/utils";
import { entitlementUpdateSchema, validateApplicationRequest } from "@/lib/verify-api/schemas/application";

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
  } else if (raw.templateId === "998") {
    protocol = "oidc";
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

  const providerId =
    typeof samlProps.providerId === "string"
      ? samlProps.providerId
      : typeof samlProps.serviceProviderId === "string"
        ? samlProps.serviceProviderId
        : undefined;

  const accessType =
    typeof entitlement.accessType === "string"
      ? entitlement.accessType
      : typeof (raw.accessType as unknown) === "string"
        ? String(raw.accessType)
        : undefined;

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
    providerId,
    acsUrl:
      typeof samlProps.assertionConsumerServiceUrl === "string"
        ? samlProps.assertionConsumerServiceUrl
        : undefined,
    entitlementType: accessType,
    createdAt: typeof raw.created === "string" ? raw.created : undefined,
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = resolveTenantIdFromSearch(searchParams);
  try {
    const { data, headers } = await verifyApiRequest<{
      _embedded?: { applications?: Record<string, unknown>[] };
      applications?: Record<string, unknown>[];
    }>(tenantId, "/v1.0/applications?limit=100");

    const rawList = data?._embedded?.applications ?? data?.applications ?? [];

    // IBM Verify SaaS's list endpoint returns lightweight HAL summaries (ID in _links.self.href,
    // without full providers.oidc.properties.clientId or entitlement). Hydrate up to 20 apps
    // in parallel so protocol, clientId, redirectUris, and entitlements display accurately.
    const hydrateLimit = 20;
    const hydratedRecords = await Promise.all(
      rawList.map(async (raw, idx) => {
        const appId = extractAppId(raw, idx);
        const alreadyHasProviders =
          raw.providers &&
          typeof raw.providers === "object" &&
          ("oidc" in (raw.providers as Record<string, unknown>) ||
            "saml" in (raw.providers as Record<string, unknown>));

        if (!alreadyHasProviders && idx < hydrateLimit && appId && !appId.startsWith("app-")) {
          try {
            const detail = await verifyApiRequest<Record<string, unknown>>(
              tenantId,
              `/v1.0/applications/${encodeURIComponent(appId)}`
            );
            if (detail.data && typeof detail.data === "object") {
              return { ...raw, ...detail.data, id: appId };
            }
          } catch {
            // Fall back to summary record if individual app detail fails
          }
        }
        return raw;
      })
    );

    const applications = hydratedRecords.map((rec, idx) => mapVerifyAppRecord(rec, idx));
    return NextResponse.json(
      { applications, isDemo: isSandboxTenantId(tenantId) },
      {
        headers: buildVerifyProxyResponseHeaders(
          "GET /v1.0/applications (+ detail hydration)",
          headers
        ),
      }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "VERIFY_API_ERROR",
        messageDescription:
          apiErr?.messageDescription ?? "Failed to fetch applications from IBM Verify.",
        raw: apiErr?.raw,
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders(
          "GET /v1.0/applications",
          apiErr?.upstreamHeaders
        ),
      }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      tenantId?: string;
      demoMode?: boolean;
      protocol: "oidc" | "saml";
      endpointVersion?: string;
      entitlementMode?: "all_users_and_groups" | "assigned_only";
      assignedGroupIds?: string[];
      payload: Record<string, unknown>;
    };

    const tenantId = resolveTenantId(body);
    const isDemo = isSandboxTenantId(tenantId);
    const endpointPrefix = body.endpointVersion || "/oidc/endpoint/default";

    if (isSafeModeBlocked(tenantId, isDemo)) {
      return NextResponse.json(safeModeBlockedPayload(), {
        status: 403,
        headers: { "x-verify-upstream": "POST /v1.0/applications [BLOCKED: SAFE MODE]" },
      });
    }

    // Never send a body IBM's documented schema would not accept.
    const check = validateApplicationRequest(body.payload);
    if (!check.ok) {
      return NextResponse.json(
        {
          messageId: "VS_SCHEMA_INVALID",
          messageDescription: `The request body doesn't match IBM's documented application schema: ${check.issues
            .map((i) => `${i.path || "(body)"} — ${i.message}`)
            .join("; ")}`,
          issues: check.issues,
        },
        { status: 400 }
      );
    }

    const { data, tenant, headers } = await verifyApiRequest<Record<string, unknown>>(
      tenantId,
      "/v1.0/applications",
      {
        method: "POST",
        body: JSON.stringify(body.payload),
      }
    );

    const baseUrl = normalizeTenantUrl(tenant.tenantUrl);
    let id = extractAppId(data);
    if (!id) {
      const loc = headers.get("location");
      if (loc) {
        const seg = loc.split("?")[0].split("/").filter(Boolean).pop();
        if (seg) id = seg;
      }
    }

    let fullData = data;

    // IBM Verify POST /v1.0/applications often returns 201 with Location header and minimal/empty body.
    // Hydrate the created application to retrieve its generated clientId, clientSecret, and config.
    const hasProviders =
      fullData.providers &&
      typeof fullData.providers === "object" &&
      Object.keys(fullData.providers).length > 0;
    if (!hasProviders && id) {
      try {
        const fetched = await verifyApiRequest<Record<string, unknown>>(
          tenantId,
          `/v1.0/applications/${encodeURIComponent(id)}`
        );
        if (fetched.data) fullData = { ...fullData, ...fetched.data };
      } catch {
        // Keep creation response
      }
    }

    // Who may sign in. Documented API: POST /v1.0/owner/applications/{applicationId}/entitlements
    // (docs: updateentitlements). A failure here does not undo the create, so it is reported back.
    let entitlementWarning: string | undefined;
    const groupIds = (body.assignedGroupIds ?? []).filter((g) => typeof g === "string" && g);
    const entitlementBody =
      body.entitlementMode === "all_users_and_groups"
        ? { birthRightAccess: true }
        : groupIds.length > 0
          ? { additions: groupIds.map((g) => ({ assignee: { subjectId: g, subjectType: "group" as const } })) }
          : undefined;
    if (id && entitlementBody && entitlementUpdateSchema.safeParse(entitlementBody).success) {
      try {
        await verifyApiRequest(tenantId, `/v1.0/owner/applications/${encodeURIComponent(id)}/entitlements`, {
          method: "POST",
          body: JSON.stringify(entitlementBody),
        });
      } catch (e) {
        const ee = e as VerifyApiErrorPayload;
        entitlementWarning = `The application was created, but setting who may sign in failed (${ee?.status ?? "error"}${
          ee?.messageId ? ` ${ee.messageId}` : ""
        }). Entitle users or groups in the admin console, or check that the API client has manageAppAccessAdmin or manageAppAccessOwner.`;
      }
    }

    const name = String(fullData.name ?? body.payload.name ?? "Application");
    const respProviders = (fullData.providers as Record<string, unknown> | undefined) ?? {};

    if (body.protocol === "oidc") {
      const oidcProps =
        ((respProviders.oidc as Record<string, unknown> | undefined)?.properties as
          | Record<string, unknown>
          | undefined) ?? {};
      const issuer = `${baseUrl}${endpointPrefix}`;
      const result: ProvisionedAppResult = {
        id,
        name,
        protocol: "oidc",
        clientId: typeof oidcProps.clientId === "string" ? oidcProps.clientId : undefined,
        clientSecret:
          typeof oidcProps.clientSecret === "string" ? oidcProps.clientSecret : undefined,
        issuer,
        discoveryUrl: `${issuer}/.well-known/openid-configuration`,
        authorizationEndpoint: `${issuer}/authorize`,
        tokenEndpoint: `${issuer}/token`,
        jwksUri: `${issuer}/jwks`,
        rawResponse: fullData,
        isDemo,
      };
      return NextResponse.json(
        { application: result, entitlementWarning },
        {
          status: 201,
          headers: buildVerifyProxyResponseHeaders("POST /v1.0/applications", headers),
        }
      );
    } else {
      const samlProps =
        ((respProviders.saml as Record<string, unknown> | undefined)?.properties as
          | Record<string, unknown>
          | undefined) ?? {};
      const result: ProvisionedAppResult = {
        id,
        name,
        protocol: "saml",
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
        issuer: `${baseUrl}/saml/sps/saml20ip/saml20`,
        samlSsoUrl: `${baseUrl}/saml/sps/saml20ip/saml20/login`,
        samlMetadataUrl: `${baseUrl}/v1.0/saml/federations/saml20ip/metadata?appId=${id}`,
        rawResponse: fullData,
        isDemo,
      };
      return NextResponse.json(
        { application: result, entitlementWarning },
        {
          status: 201,
          headers: buildVerifyProxyResponseHeaders("POST /v1.0/applications", headers),
        }
      );
    }
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "PROVISION_FAILED",
        messageDescription:
          apiErr?.messageDescription ?? "Failed to provision application in IBM Verify.",
        raw: apiErr?.raw,
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders(
          "POST /v1.0/applications",
          apiErr?.upstreamHeaders
        ),
      }
    );
  }
}
