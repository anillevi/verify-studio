import { getSandboxState } from "@/lib/server/sandbox/state";
import { listPublicTenants, getTenantWithSecret } from "@/lib/server/tenant-store";
import { fetchOidcDiscovery, verifyApiRequest } from "@/lib/server/verify-client";
import {
  DEMO_DIRECTORY_ATTRIBUTES,
  DEMO_DISCOVERY_DOC,
  DEMO_TENANT_URL,
  buildDemoAuditEvents,
  getDemoApplications,
} from "@/lib/server/demo-crypto";
import { inspectTokenOrSaml } from "@/lib/server/xray-inspector";
import { runPostureAudit, type AuditedAppRecord } from "@/lib/posture-auditor";

export interface McpToolDefinition {
  name: string;
  description: string;
  readOnlyHint: boolean;
  inputSchema: {
    type: "object";
    properties: Record<string, { type: string; description: string; default?: unknown }>;
    required?: string[];
  };
}

export const VERIFY_MCP_SERVER_INFO = {
  name: "verify-studio-mcp",
  version: "1.0.0",
  protocolVersion: "2024-11-05",
  description:
    "Local read-only Model Context Protocol server for IBM Verify (SaaS). Exposes tenant apps, attributes, audit events, posture checks, and token diagnostics without ever revealing raw API secrets.",
};

export const VERIFY_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "verify_list_tenants",
    description:
      "List configured IBM Verify (SaaS) tenants in Verify Studio (metadata only — client secrets are never returned).",
    readOnlyHint: true,
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "verify_list_applications",
    description:
      "List hydrated OIDC and SAML applications on an IBM Verify SaaS tenant (or __demo__), including client IDs, redirect URIs, grant types, and PKCE enforcement.",
    readOnlyHint: true,
    inputSchema: {
      type: "object",
      properties: {
        tenantId: {
          type: "string",
          description: "Tenant ID from verify_list_tenants, or '__demo__' for Demo Mode.",
        },
        limit: {
          type: "number",
          description: "Maximum number of hydrated applications to return (default 20).",
          default: 20,
        },
      },
      required: ["tenantId"],
    },
  },
  {
    name: "verify_list_attributes",
    description:
      "List Cloud Directory attributes (GET /v1.0/attributes) for claim mapping and SCIM troubleshooting.",
    readOnlyHint: true,
    inputSchema: {
      type: "object",
      properties: {
        tenantId: {
          type: "string",
          description: "Tenant ID from verify_list_tenants, or '__demo__'.",
        },
      },
      required: ["tenantId"],
    },
  },
  {
    name: "verify_query_audit_events",
    description:
      "Query IBM Verify audit events (GET /v1.0/events) over a recent lookback window to diagnose authentication, MFA, OIDC, or API failures.",
    readOnlyHint: true,
    inputSchema: {
      type: "object",
      properties: {
        tenantId: {
          type: "string",
          description: "Tenant ID from verify_list_tenants, or '__demo__'.",
        },
        hoursBack: {
          type: "number",
          description: "Lookback window in hours (1 to 168, default 24).",
          default: 24,
        },
        size: {
          type: "number",
          description: "Maximum number of events to return (default 25, max 100).",
          default: 25,
        },
        eventType: {
          type: "string",
          description: "Optional Verify event_type filter (e.g. authentication, sso, management).",
        },
      },
      required: ["tenantId"],
    },
  },
  {
    name: "verify_run_posture_audit",
    description:
      "Run Verify Studio's read-only Security Posture & Non-Human Identity (NHI) audit on a Verify SaaS tenant to detect over-privileged API clients, legacy OAuth grants, missing PKCE, and auth failure spikes.",
    readOnlyHint: true,
    inputSchema: {
      type: "object",
      properties: {
        tenantId: {
          type: "string",
          description: "Tenant ID from verify_list_tenants, or '__demo__'.",
        },
      },
      required: ["tenantId"],
    },
  },
  {
    name: "verify_get_oidc_discovery",
    description:
      "Fetch the live OIDC discovery document (.well-known/openid-configuration) for a configured IBM Verify tenant.",
    readOnlyHint: true,
    inputSchema: {
      type: "object",
      properties: {
        tenantId: {
          type: "string",
          description: "Tenant ID from verify_list_tenants, or '__demo__'.",
        },
      },
      required: ["tenantId"],
    },
  },
  {
    name: "verify_inspect_token",
    description:
      "Decode and diagnose a JWT, opaque access token, or SAML 2.0 assertion with optional live JWKS signature verification against the tenant.",
    readOnlyHint: true,
    inputSchema: {
      type: "object",
      properties: {
        token: {
          type: "string",
          description: "Raw JWT, opaque token, or base64/XML SAML assertion to inspect.",
        },
        tenantId: {
          type: "string",
          description: "Optional tenant ID (or '__demo__') for live JWKS verification.",
        },
      },
      required: ["token"],
    },
  },
];

function isTruthyFlag(val: unknown): boolean {
  return val === true || val === "true" || val === 1;
}

function extractAppId(raw: Record<string, unknown>, idx: number): string {
  if (typeof raw._id === "string" && raw._id.trim()) return raw._id.trim();
  if (typeof raw.id === "string" && raw.id.trim()) return raw.id.trim();
  const links = raw._links as Record<string, unknown> | undefined;
  const selfLink = links?.self as Record<string, unknown> | undefined;
  if (typeof selfLink?.href === "string") {
    const seg = selfLink.href.split("?")[0].split("/").filter(Boolean).pop();
    if (seg) return seg;
  }
  return `app-${idx}`;
}

export async function executeMcpTool(
  name: string,
  args: Record<string, unknown> = {}
): Promise<{ result: unknown; isError?: boolean }> {
  const tenantId = typeof args.tenantId === "string" ? args.tenantId.trim() : "";
  const isDemo = tenantId === "__demo__";

  switch (name) {
    case "verify_list_tenants": {
      const tenants = await listPublicTenants();
      return {
        result: {
          count: tenants.length,
          tenants: tenants.map((t) => ({
            id: t.id,
            label: t.label,
            environment: t.environment,
            tenantUrl: t.tenantUrl,
            clientId: t.clientId,
          })),
          demoTenantId: "__demo__",
        },
      };
    }

    case "verify_list_applications": {
      if (!tenantId) {
        return { result: { error: "Missing required argument: tenantId" }, isError: true };
      }
      if (isDemo) {
        const apps = getDemoApplications();
        return { result: { isDemo: true, count: apps.length, applications: apps } };
      }
      const limit = Math.min(30, Math.max(1, Number(args.limit) || 20));
      const { data } = await verifyApiRequest<{
        _embedded?: { applications?: Record<string, unknown>[] };
        applications?: Record<string, unknown>[];
      }>(tenantId, "/v1.0/applications?limit=100");
      const rawList = data?._embedded?.applications ?? data?.applications ?? [];
      const hydrated = await Promise.all(
        rawList.slice(0, limit).map(async (raw, idx) => {
          const appId = extractAppId(raw, idx);
          try {
            const det = await verifyApiRequest<Record<string, unknown>>(
              tenantId,
              `/v1.0/applications/${encodeURIComponent(appId)}`
            );
            const merged: Record<string, unknown> = { ...raw, ...det.data, id: appId };
            const providers = (merged.providers as Record<string, unknown> | undefined) ?? {};
            const oidc = providers.oidc as Record<string, unknown> | undefined;
            const oidcProps = (oidc?.properties as Record<string, unknown> | undefined) ?? {};
            const samlProps =
              ((providers.saml as Record<string, unknown> | undefined)?.properties as
                | Record<string, unknown>
                | undefined) ?? {};
            return {
              id: appId,
              name: merged.name,
              enabled: merged.applicationState !== undefined ? isTruthyFlag(merged.applicationState) : true,
              protocol: oidc ? "oidc" : providers.saml ? "saml" : "other",
              clientId: oidcProps.clientId,
              requirePkce:
                isTruthyFlag(oidcProps.requirePkceVerification) ||
                isTruthyFlag(oidc?.requirePkceVerification),
              redirectUris: oidcProps.redirectUris,
              grantTypes: oidcProps.grantTypes,
              providerId: samlProps.providerId ?? samlProps.serviceProviderId,
              acsUrl: samlProps.assertionConsumerServiceUrl,
            };
          } catch {
            return { id: appId, name: raw.name, protocol: "unknown" };
          }
        })
      );
      return {
        result: {
          isDemo: false,
          totalFound: rawList.length,
          returned: hydrated.length,
          applications: hydrated,
        },
      };
    }

    case "verify_list_attributes": {
      if (!tenantId) {
        return { result: { error: "Missing required argument: tenantId" }, isError: true };
      }
      if (isDemo) {
        return {
          result: {
            isDemo: true,
            count: DEMO_DIRECTORY_ATTRIBUTES.length,
            attributes: DEMO_DIRECTORY_ATTRIBUTES,
          },
        };
      }
      const { data } = await verifyApiRequest<unknown>(tenantId, "/v1.0/attributes");
      const rawList = Array.isArray(data)
        ? data
        : ((data as Record<string, unknown>)?.attributes as Record<string, unknown>[]) ?? [];
      return {
        result: {
          isDemo: false,
          count: rawList.length,
          attributes: rawList.map((a: Record<string, unknown>) => ({
            name: a.name,
            description: a.description,
            schemaAttribute:
              (a.schemaAttribute as Record<string, unknown> | undefined)?.name ??
              a.schemaAttributeName,
            datatype: a.datatype,
          })),
        },
      };
    }

    case "verify_query_audit_events": {
      if (!tenantId) {
        return { result: { error: "Missing required argument: tenantId" }, isError: true };
      }
      const hoursBack = Math.min(168, Math.max(1, Number(args.hoursBack) || 24));
      const size = Math.min(100, Math.max(1, Number(args.size) || 25));
      const toMs = Date.now();
      const fromMs = toMs - hoursBack * 60 * 60 * 1000;

      if (isDemo) {
        const events = buildDemoAuditEvents(toMs - 10 * 60 * 1000).slice(0, size);
        // Note: practice tenant narrative events (HAR correlation). Route parity: /api/verify/events.
        return { result: { isDemo: true, count: events.length, events } };
      }

      const qs = new URLSearchParams({
        from: String(Math.floor(fromMs)),
        to: String(Math.floor(toMs)),
        size: String(size),
        sort_order: "desc",
      });
      if (typeof args.eventType === "string" && args.eventType.trim()) {
        qs.set("event_type", args.eventType.trim());
      }
      const { data } = await verifyApiRequest<Record<string, unknown>>(
        tenantId,
        `/v1.0/events?${qs.toString()}`
      );
      const responseObj = (data?.response as Record<string, unknown> | undefined) ?? data;
      const eventsContainer =
        (responseObj?.events as Record<string, unknown> | undefined) ?? {};
      const rawList: Record<string, unknown>[] = Array.isArray(eventsContainer.events)
        ? (eventsContainer.events as Record<string, unknown>[])
        : Array.isArray(responseObj?.events)
          ? (responseObj.events as Record<string, unknown>[])
          : [];

      return {
        result: {
          isDemo: false,
          count: rawList.length,
          events: rawList.map((ev) => {
            const d = (ev.data as Record<string, unknown> | undefined) ?? {};
            return {
              id: ev.id,
              timeIso: ev.time ? new Date(Number(ev.time)).toISOString() : undefined,
              type: ev.type,
              result: d.result ?? ev.result,
              username: d.username ?? d.performedby_username,
              applicationName: d.applicationname,
              clientId: d.clientid ?? d.client_id,
              cause: d.cause ?? d.reason,
            };
          }),
        },
      };
    }

    case "verify_run_posture_audit": {
      if (!tenantId) {
        return { result: { error: "Missing required argument: tenantId" }, isError: true };
      }
      if (isDemo) {
        const report = runPostureAudit({
          tenantLabel: "Demo Tenant (demo.verify.ibm.com)",
          tenantUrl: DEMO_TENANT_URL,
          environment: "Dev",
          isDemo: true,
          apps: getDemoApplications().map((a) => ({
            id: a.id,
            name: a.name,
            protocol: a.protocol,
            enabled: a.applicationState ?? true,
            clientId: a.clientId,
            requirePkce: a.requirePkce,
            grantTypes: a.grantTypes ?? [],
            redirectUris: a.redirectUris ?? [],
          })),
          apiClients: getSandboxState().apiClients.map((c) => ({
            id: c.id,
            clientName: c.clientName,
            enabled: c.enabled,
            entitlements: c.entitlements,
            ipFilterCount: c.ipFilters.length,
          })),
          accessPoliciesCount: 2,
          accessPoliciesAccessible: true,
          recentEventsTotal: 28,
          recentEventsFailures: 4,
          eventsAccessible: true,
          apiClientsAccessible: true,
        });
        return {
          result: {
            score: report.score,
            grade: report.grade,
            counts: report.counts,
            inventory: report.inventory,
            topFindings: report.findings.slice(0, 10),
          },
        };
      }

      const tenant = await getTenantWithSecret(tenantId);
      if (!tenant) {
        return { result: { error: `Tenant '${tenantId}' not found.` }, isError: true };
      }

      const apps: AuditedAppRecord[] = [];
      const apiClients: {
        id: string;
        clientName: string;
        enabled: boolean;
        entitlements: string[];
        ipFilterCount: number;
      }[] = [];

      await Promise.all([
        (async () => {
          try {
            const res = await verifyApiRequest<{
              _embedded?: { applications?: Record<string, unknown>[] };
              applications?: Record<string, unknown>[];
            }>(tenantId, "/v1.0/applications?limit=100");
            const list = res.data?._embedded?.applications ?? res.data?.applications ?? [];
            for (let i = 0; i < Math.min(20, list.length); i++) {
              const id = extractAppId(list[i], i);
              try {
                const det = await verifyApiRequest<Record<string, unknown>>(
                  tenantId,
                  `/v1.0/applications/${encodeURIComponent(id)}`
                );
                const raw = { ...list[i], ...det.data };
                const oidc = (raw.providers as Record<string, unknown> | undefined)?.oidc as
                  | Record<string, unknown>
                  | undefined;
                const props = (oidc?.properties as Record<string, unknown> | undefined) ?? {};
                const gt = (props.grantTypes as Record<string, unknown> | undefined) ?? {};
                const grantTypes: string[] = [];
                if (isTruthyFlag(gt.authorizationCode)) grantTypes.push("authorization_code");
                if (isTruthyFlag(gt.ropc)) grantTypes.push("password");
                if (isTruthyFlag(gt.implicit)) grantTypes.push("implicit");
                if (isTruthyFlag(gt.clientCredentials)) grantTypes.push("client_credentials");
                apps.push({
                  id,
                  name: String(raw.name ?? "App"),
                  protocol: oidc ? "oidc" : "other",
                  enabled: true,
                  clientId: typeof props.clientId === "string" ? props.clientId : undefined,
                  requirePkce:
                    isTruthyFlag(props.requirePkceVerification) ||
                    isTruthyFlag(oidc?.requirePkceVerification),
                  grantTypes,
                  redirectUris: Array.isArray(props.redirectUris)
                    ? (props.redirectUris as string[])
                    : [],
                });
              } catch {
                // skip
              }
            }
          } catch {
            // skip
          }
        })(),
        (async () => {
          try {
            const res = await verifyApiRequest<Record<string, unknown>>(
              tenantId,
              "/v1.0/apiclients"
            );
            const list =
              (res.data?.apiClients as Record<string, unknown>[] | undefined) ??
              ((res.data?._embedded as Record<string, unknown> | undefined)?.apiClients as
                | Record<string, unknown>[]
                | undefined) ??
              [];
            for (const c of list) {
              apiClients.push({
                id: String(c.id ?? c.clientId ?? ""),
                clientName: String(c.clientName ?? c.name ?? "API Client"),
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
              });
            }
          } catch {
            // skip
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
        accessPoliciesCount: 0,
        accessPoliciesAccessible: false,
        recentEventsTotal: 0,
        recentEventsFailures: 0,
        eventsAccessible: false,
        apiClientsAccessible: apiClients.length > 0,
      });

      return {
        result: {
          tenant: report.tenantLabel,
          score: report.score,
          grade: report.grade,
          counts: report.counts,
          inventory: report.inventory,
          topFindings: report.findings.slice(0, 12).map((f) => ({
            ruleId: f.ruleId,
            severity: f.severity,
            title: f.title,
            resourceName: f.resourceName,
            summary: f.summary,
            remediation: f.remediation,
          })),
        },
      };
    }

    case "verify_get_oidc_discovery": {
      if (!tenantId) {
        return { result: { error: "Missing required argument: tenantId" }, isError: true };
      }
      if (isDemo) {
        return { result: { isDemo: true, discovery: DEMO_DISCOVERY_DOC } };
      }
      const tenant = await getTenantWithSecret(tenantId);
      if (!tenant) {
        return { result: { error: `Tenant '${tenantId}' not found.` }, isError: true };
      }
      const { discovery, discoveryEndpoint } = await fetchOidcDiscovery(tenant.tenantUrl);
      return { result: { discoveryEndpoint, discovery } };
    }

    case "verify_inspect_token": {
      const token = typeof args.token === "string" ? args.token.trim() : "";
      if (!token) {
        return { result: { error: "Missing required argument: token" }, isError: true };
      }
      let tenantUrl: string | undefined;
      if (tenantId && !isDemo) {
        const tenant = await getTenantWithSecret(tenantId);
        tenantUrl = tenant?.tenantUrl;
      }
      const inspection = await inspectTokenOrSaml({
        input: token,
        activeTenantUrl: tenantUrl,
        demoMode: isDemo || !tenantUrl,
      });
      return { result: inspection };
    }

    default:
      return {
        result: { error: `Unknown MCP tool '${name}'. Call tools/list to see available tools.` },
        isError: true,
      };
  }
}
