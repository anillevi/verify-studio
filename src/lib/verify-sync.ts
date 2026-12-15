import type {
  VerifyApplicationSummary,
  VerifyDirectoryAttribute,
} from "@/lib/types";

export type SyncResourceKind =
  | "applications"
  | "attributes"
  | "accessPolicies"
  | "apiClients";

export interface SyncAccessPolicyRecord {
  id: string;
  name: string;
  description?: string;
  ruleCount?: number;
  defaultAction?: string;
  active?: boolean;
  lastModified?: string;
}

export interface SyncApiClientRecord {
  id: string;
  clientName: string;
  description?: string;
  enabled: boolean;
  entitlements: string[];
  ipFilterCount?: number;
  created?: string;
}

export interface SyncResourceFetchStatus {
  kind: SyncResourceKind;
  ok: boolean;
  count: number;
  warning?: string;
}

export interface TenantConfigSnapshot {
  schemaVersion: "1.0";
  capturedAt: string;
  sourceLabel: string;
  tenantUrl: string;
  environment?: string;
  isDemo: boolean;
  resourceStatus: Record<SyncResourceKind, SyncResourceFetchStatus>;
  applications: VerifyApplicationSummary[];
  attributes: VerifyDirectoryAttribute[];
  accessPolicies: SyncAccessPolicyRecord[];
  apiClients: SyncApiClientRecord[];
}

export type DiffStatus =
  | "only_in_source"
  | "only_in_target"
  | "modified"
  | "identical";

export interface FieldDiff {
  field: string;
  label: string;
  sourceValue: unknown;
  targetValue: unknown;
  securitySensitive?: boolean;
  note?: string;
}

export interface ResourceDiffItem {
  key: string;
  kind: SyncResourceKind;
  name: string;
  subtitle?: string;
  status: DiffStatus;
  fieldDiffs: FieldDiff[];
  securityDrift: boolean;
  sourceItem?: Record<string, unknown>;
  targetItem?: Record<string, unknown>;
}

export interface TenantDiffSummary {
  sourceLabel: string;
  targetLabel: string;
  computedAt: string;
  totals: {
    onlyInSource: number;
    onlyInTarget: number;
    modified: number;
    identical: number;
    securityDrifts: number;
  };
  byKind: Record<SyncResourceKind, ResourceDiffItem[]>;
}

function normalizeStringArray(arr?: string[]): string[] {
  if (!Array.isArray(arr)) return [];
  return [...arr].map((s) => String(s).trim()).filter(Boolean).sort();
}

function valuesEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function diffApplication(
  src: VerifyApplicationSummary,
  tgt: VerifyApplicationSummary
): FieldDiff[] {
  const diffs: FieldDiff[] = [];

  const compare = (
    field: string,
    label: string,
    sVal: unknown,
    tVal: unknown,
    securitySensitive = false,
    note?: string
  ) => {
    if (!valuesEqual(sVal, tVal)) {
      diffs.push({
        field,
        label,
        sourceValue: sVal ?? null,
        targetValue: tVal ?? null,
        securitySensitive,
        note,
      });
    }
  };

  compare("protocol", "Protocol", src.protocol, tgt.protocol, true);
  compare(
    "applicationState",
    "Enabled state",
    src.applicationState ?? true,
    tgt.applicationState ?? true,
    false
  );
  compare(
    "requirePkce",
    "Require PKCE",
    Boolean(src.requirePkce),
    Boolean(tgt.requirePkce),
    true,
    Boolean(src.requirePkce) && !Boolean(tgt.requirePkce)
      ? "Target does not enforce PKCE while source requires it."
      : undefined
  );
  compare(
    "grantTypes",
    "OAuth grant types",
    normalizeStringArray(src.grantTypes),
    normalizeStringArray(tgt.grantTypes),
    true
  );
  compare(
    "redirectUris",
    "Redirect URIs",
    normalizeStringArray(src.redirectUris),
    normalizeStringArray(tgt.redirectUris),
    true,
    "Check environment-specific hostnames (localhost/dev vs prod) before promoting."
  );
  compare(
    "entitlementType",
    "Access entitlement",
    src.entitlementType ?? "unspecified",
    tgt.entitlementType ?? "unspecified",
    true
  );
  if (src.protocol === "saml" || tgt.protocol === "saml") {
    compare("providerId", "SAML Provider / Entity ID", src.providerId, tgt.providerId, true);
    compare("acsUrl", "SAML ACS URL", src.acsUrl, tgt.acsUrl, true);
  }
  compare("companyName", "Company name", src.companyName ?? "", tgt.companyName ?? "", false);

  return diffs;
}

function diffAttribute(
  src: VerifyDirectoryAttribute,
  tgt: VerifyDirectoryAttribute
): FieldDiff[] {
  const diffs: FieldDiff[] = [];
  if (src.schemaAttributeName !== tgt.schemaAttributeName) {
    diffs.push({
      field: "schemaAttributeName",
      label: "Schema attribute",
      sourceValue: src.schemaAttributeName,
      targetValue: tgt.schemaAttributeName,
      securitySensitive: false,
    });
  }
  if ((src.dataType ?? "string") !== (tgt.dataType ?? "string")) {
    diffs.push({
      field: "dataType",
      label: "Data type",
      sourceValue: src.dataType ?? "string",
      targetValue: tgt.dataType ?? "string",
      securitySensitive: false,
    });
  }
  if ((src.scimName ?? "") !== (tgt.scimName ?? "")) {
    diffs.push({
      field: "scimName",
      label: "SCIM mapping",
      sourceValue: src.scimName ?? "",
      targetValue: tgt.scimName ?? "",
      securitySensitive: false,
    });
  }
  return diffs;
}

function diffAccessPolicy(
  src: SyncAccessPolicyRecord,
  tgt: SyncAccessPolicyRecord
): FieldDiff[] {
  const diffs: FieldDiff[] = [];
  if (src.active !== tgt.active) {
    diffs.push({
      field: "active",
      label: "Policy active",
      sourceValue: src.active ?? true,
      targetValue: tgt.active ?? true,
      securitySensitive: true,
    });
  }
  if ((src.ruleCount ?? 0) !== (tgt.ruleCount ?? 0)) {
    diffs.push({
      field: "ruleCount",
      label: "Rule count",
      sourceValue: src.ruleCount ?? 0,
      targetValue: tgt.ruleCount ?? 0,
      securitySensitive: true,
      note: "Different rule count may alter MFA step-up or deny decisions.",
    });
  }
  if ((src.defaultAction ?? "") !== (tgt.defaultAction ?? "")) {
    diffs.push({
      field: "defaultAction",
      label: "Default action",
      sourceValue: src.defaultAction ?? "",
      targetValue: tgt.defaultAction ?? "",
      securitySensitive: true,
    });
  }
  return diffs;
}

function diffApiClient(
  src: SyncApiClientRecord,
  tgt: SyncApiClientRecord
): FieldDiff[] {
  const diffs: FieldDiff[] = [];
  if (src.enabled !== tgt.enabled) {
    diffs.push({
      field: "enabled",
      label: "Enabled",
      sourceValue: src.enabled,
      targetValue: tgt.enabled,
      securitySensitive: true,
    });
  }
  const srcEnt = normalizeStringArray(src.entitlements);
  const tgtEnt = normalizeStringArray(tgt.entitlements);
  if (!valuesEqual(srcEnt, tgtEnt)) {
    diffs.push({
      field: "entitlements",
      label: "API entitlements",
      sourceValue: srcEnt,
      targetValue: tgtEnt,
      securitySensitive: true,
      note: "Verify least-privilege scopes on target API client.",
    });
  }
  return diffs;
}

function compareCollection<T extends object>(
  kind: SyncResourceKind,
  sourceList: T[],
  targetList: T[],
  getKey: (item: T) => string,
  getName: (item: T) => string,
  getSubtitle: (item: T) => string | undefined,
  diffFn: (src: T, tgt: T) => FieldDiff[]
): ResourceDiffItem[] {
  const srcMap = new Map<string, T>();
  const tgtMap = new Map<string, T>();

  for (const item of sourceList) {
    srcMap.set(getKey(item).toLowerCase(), item);
  }
  for (const item of targetList) {
    tgtMap.set(getKey(item).toLowerCase(), item);
  }

  const allKeys = Array.from(new Set([...srcMap.keys(), ...tgtMap.keys()])).sort();
  const results: ResourceDiffItem[] = [];

  for (const key of allKeys) {
    const src = srcMap.get(key);
    const tgt = tgtMap.get(key);

    if (src && !tgt) {
      results.push({
        key: `${kind}:${key}`,
        kind,
        name: getName(src),
        subtitle: getSubtitle(src),
        status: "only_in_source",
        fieldDiffs: [],
        securityDrift: kind === "accessPolicies" || kind === "apiClients",
        sourceItem: src as unknown as Record<string, unknown>,
      });
    } else if (!src && tgt) {
      results.push({
        key: `${kind}:${key}`,
        kind,
        name: getName(tgt),
        subtitle: getSubtitle(tgt),
        status: "only_in_target",
        fieldDiffs: [],
        securityDrift: kind === "apiClients",
        targetItem: tgt as unknown as Record<string, unknown>,
      });
    } else if (src && tgt) {
      const fieldDiffs = diffFn(src, tgt);
      const securityDrift = fieldDiffs.some((d) => d.securitySensitive);
      results.push({
        key: `${kind}:${key}`,
        kind,
        name: getName(src),
        subtitle: getSubtitle(src) || getSubtitle(tgt),
        status: fieldDiffs.length > 0 ? "modified" : "identical",
        fieldDiffs,
        securityDrift,
        sourceItem: src as unknown as Record<string, unknown>,
        targetItem: tgt as unknown as Record<string, unknown>,
      });
    }
  }

  // Sort modified / missing / extra above identical
  const order: Record<DiffStatus, number> = {
    modified: 0,
    only_in_source: 1,
    only_in_target: 2,
    identical: 3,
  };
  results.sort((a, b) => {
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    return a.name.localeCompare(b.name);
  });

  return results;
}

export function computeTenantDiff(
  source: TenantConfigSnapshot,
  target: TenantConfigSnapshot
): TenantDiffSummary {
  const byKind: Record<SyncResourceKind, ResourceDiffItem[]> = {
    applications: compareCollection(
      "applications",
      source.applications,
      target.applications,
      (a) => a.name.trim(),
      (a) => a.name,
      (a) => `${a.protocol.toUpperCase()}${a.clientId ? ` · ${a.clientId.slice(0, 14)}…` : ""}`,
      diffApplication
    ),
    attributes: compareCollection(
      "attributes",
      source.attributes,
      target.attributes,
      (a) => a.name.trim(),
      (a) => a.name,
      (a) => a.schemaAttributeName,
      diffAttribute
    ),
    accessPolicies: compareCollection(
      "accessPolicies",
      source.accessPolicies,
      target.accessPolicies,
      (p) => p.name.trim(),
      (p) => p.name,
      (p) => p.description || `${p.ruleCount ?? 0} rules`,
      diffAccessPolicy
    ),
    apiClients: compareCollection(
      "apiClients",
      source.apiClients,
      target.apiClients,
      (c) => c.clientName.trim(),
      (c) => c.clientName,
      (c) => `${c.entitlements.length} entitlements`,
      diffApiClient
    ),
  };

  const all = Object.values(byKind).flat();
  return {
    sourceLabel: source.sourceLabel,
    targetLabel: target.sourceLabel,
    computedAt: new Date().toISOString(),
    totals: {
      onlyInSource: all.filter((i) => i.status === "only_in_source").length,
      onlyInTarget: all.filter((i) => i.status === "only_in_target").length,
      modified: all.filter((i) => i.status === "modified").length,
      identical: all.filter((i) => i.status === "identical").length,
      securityDrifts: all.filter((i) => i.securityDrift).length,
    },
    byKind,
  };
}

export function generateDiffMarkdownReport(
  diff: TenantDiffSummary,
  source: TenantConfigSnapshot,
  target: TenantConfigSnapshot
): string {
  const lines: string[] = [
    `# IBM Security Verify Config Drift Report`,
    ``,
    `- **Source (Desired):** ${source.sourceLabel} (\`${source.tenantUrl}\`)`,
    `- **Target (Compared):** ${target.sourceLabel} (\`${target.tenantUrl}\`)`,
    `- **Computed At:** ${diff.computedAt}`,
    ``,
    `## Summary`,
    `| Metric | Count |`,
    `| --- | ---: |`,
    `| Modified | ${diff.totals.modified} |`,
    `| Missing in target (only in source) | ${diff.totals.onlyInSource} |`,
    `| Extra in target (drift) | ${diff.totals.onlyInTarget} |`,
    `| In sync | ${diff.totals.identical} |`,
    `| Security-sensitive drifts | ${diff.totals.securityDrifts} |`,
    ``,
  ];

  const labels: Record<SyncResourceKind, string> = {
    applications: "Applications (`/v1.0/applications`)",
    attributes: "Directory Attributes (`/v1.0/attributes`)",
    accessPolicies: "Access Policies (`/v2.0/policy/access`)",
    apiClients: "API Clients (`/v1.0/apiclients`)",
  };

  for (const kind of Object.keys(labels) as SyncResourceKind[]) {
    const items = diff.byKind[kind].filter((i) => i.status !== "identical");
    lines.push(`## ${labels[kind]}`);
    if (items.length === 0) {
      lines.push(`No differences detected.`, ``);
      continue;
    }
    for (const item of items) {
      const tag =
        item.status === "only_in_source"
          ? "CREATE IN TARGET"
          : item.status === "only_in_target"
            ? "EXTRA IN TARGET"
            : "MODIFIED";
      lines.push(
        `- **[${tag}]** \`${item.name}\`${item.securityDrift ? " *(security-sensitive)*" : ""}`
      );
      for (const fd of item.fieldDiffs) {
        lines.push(
          `  - **${fd.label}**: source \`${JSON.stringify(fd.sourceValue)}\` → target \`${JSON.stringify(fd.targetValue)}\``
        );
      }
    }
    lines.push(``);
  }

  return lines.join("\n");
}

export function buildPromotionCurlPlan(
  diff: TenantDiffSummary,
  targetTenantUrl: string
): string {
  const base = targetTenantUrl.replace(/\/+$/, "");
  const missingApps = diff.byKind.applications.filter(
    (i) => i.status === "only_in_source" && i.sourceItem
  );
  const modifiedApps = diff.byKind.applications.filter(
    (i) => i.status === "modified" && i.sourceItem && i.targetItem
  );

  const lines: string[] = [
    `# IBM Security Verify SaaS Promotion Plan (Dry-Run Script)`,
    `# Target Tenant: ${base}`,
    `# 1. Obtain an OAuth2 access token with Manage applications entitlement:`,
    `ACCESS_TOKEN="<paste-bearer-token-from-${base}/v1.0/endpoint/default/token>"`,
    ``,
  ];

  if (missingApps.length === 0 && modifiedApps.length === 0) {
    lines.push(`# No application promotions required — target applications match source.`);
    return lines.join("\n");
  }

  for (const item of missingApps) {
    const app = item.sourceItem as unknown as VerifyApplicationSummary;
    const isOidc = app.protocol === "oidc";
    const payload = isOidc
      ? {
          name: app.name,
          companyName: app.companyName || "Organization",
          templateId: "1",
          applicationState: app.applicationState ?? true,
          providers: {
            sso: { userOptions: "oidc" },
            oidc: {
              requirePkceVerification: String(Boolean(app.requirePkce)),
              properties: {
                redirectUris: app.redirectUris ?? [],
                grantTypes: {
                  authorizationCode: String(
                    (app.grantTypes ?? []).includes("authorization_code")
                  ),
                  clientCredentials: String(
                    (app.grantTypes ?? []).includes("client_credentials")
                  ),
                  implicit: String((app.grantTypes ?? []).includes("implicit")),
                },
                generateRefreshToken: String(
                  (app.grantTypes ?? []).includes("refresh_token")
                ),
              },
            },
          },
        }
      : {
          name: app.name,
          companyName: app.companyName || "Organization",
          templateId: "1",
          applicationState: app.applicationState ?? true,
          providers: {
            sso: { userOptions: "saml20" },
            saml: {
              properties: {
                companyName: app.companyName || "Organization",
                providerId: app.providerId || "https://sp.example.com/saml",
                assertionConsumerServiceUrl:
                  app.acsUrl || "https://sp.example.com/saml/acs",
              },
            },
          },
        };

    lines.push(
      `# [CREATE] ${app.name} (${app.protocol.toUpperCase()})`,
      `curl -sS -X POST "${base}/v1.0/applications" \\`,
      `  -H "Authorization: Bearer \${ACCESS_TOKEN}" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '${JSON.stringify(payload, null, 2)}'`,
      ``
    );
  }

  for (const item of modifiedApps) {
    const tgt = item.targetItem as unknown as VerifyApplicationSummary;
    lines.push(
      `# [REVIEW & UPDATE] ${item.name} (Target ID: ${tgt.id})`,
      `# Changed fields: ${item.fieldDiffs.map((f) => f.label).join(", ")}`,
      `# Fetch target app first, merge desired fields, then PUT "${base}/v1.0/applications/${tgt.id}"`,
      ``
    );
  }

  return lines.join("\n");
}
