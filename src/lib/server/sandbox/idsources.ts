/**
 * Practice-tenant identity sources, shaped like the live tenant's GET /v2.0/identitysources
 * (instanceName, id, enabled, predefined, properties[{key,value,sensitive}], sourceTypeId,
 * status). Type ids and realms are the ones GET /v1.0/identitysourcetypes returned.
 * Scenario "idp-public-signup": a GitHub source with JIT and no linking is shown to every
 * user, its secret is not marked sensitive, and Cloud Directory is hidden from admins.
 */
type Json = Record<string, unknown>;

export const SOURCE_TYPES: Json[] = [
  { id: 1, providerType: "facebook", sourceCategory: "social", displayName: "Facebook", realmName: "www.facebook.com", multiInstance: false, enabled: true },
  { id: 3, providerType: "google", sourceCategory: "social", displayName: "Google", realmName: "www.google.com", multiInstance: false, enabled: true },
  { id: 4, providerType: "saml20", sourceCategory: "saml", displayName: "SAML Enterprise", realmName: "", multiInstance: true, enabled: true },
  { id: 5, providerType: "ibmldap", sourceCategory: "localregistry", displayName: "Cloud Directory", realmName: "cloudIdentityRealm", multiInstance: false, enabled: true },
  { id: 7, providerType: "ibmid", sourceCategory: "social", displayName: "IBMid", realmName: "www.ibm.com", multiInstance: false, enabled: true },
  { id: 17, providerType: "github", sourceCategory: "social", displayName: "GitHub", realmName: "www.github.com", multiInstance: false, enabled: true },
  { id: 19, providerType: "enterpriseoidc", sourceCategory: "oidc", displayName: "OIDC Enterprise", realmName: "", multiInstance: true, enabled: true },
];

export interface SandboxIdentitySource {
  id: string;
  instanceName: string;
  enabled: boolean;
  predefined: boolean;
  sourceTypeId: number;
  status: "configured" | "unconfigured";
  properties: { key: string; value: string; sensitive: boolean }[];
}

const p = (key: string, value: string, sensitive = false) => ({ key, value, sensitive });

export const GITHUB_SOURCE_ID = "ids-github";
export const CLOUD_DIRECTORY_ID = "ids-cloud-directory";
export const ENTRA_SOURCE_ID = "ids-entra";

export function defaultSources(): SandboxIdentitySource[] {
  return [
    {
      id: CLOUD_DIRECTORY_ID,
      instanceName: "Cloud Directory",
      enabled: true,
      predefined: false,
      sourceTypeId: 5,
      status: "configured",
      properties: [p("realm", "cloudIdentityRealm"), p("show_admin_user", "true"), p("show_end_user", "true"), p("show_end_user_fido", "true"), p("show_end_user_qr", "false")],
    },
    {
      id: ENTRA_SOURCE_ID,
      instanceName: "Acme Entra ID",
      enabled: true,
      predefined: false,
      sourceTypeId: 4,
      status: "configured",
      properties: [p("realm", "acme.onmicrosoft.com"), p("show_admin_user", "true"), p("show_end_user", "true"), p("identityLinkingEnabled", "false"), p("jitEnabled", "true")],
    },
    {
      id: "ids-ibmid",
      instanceName: "IBMid",
      enabled: true,
      predefined: false,
      sourceTypeId: 7,
      status: "configured",
      properties: [p("client_id", "*******", true), p("client_secret", "*******", true), p("realm", "www.ibm.com"), p("show_admin_user", "false"), p("show_end_user", "false")],
    },
  ];
}

export function githubSource(fixed: boolean): SandboxIdentitySource {
  return {
    id: GITHUB_SOURCE_ID,
    instanceName: "GitHub",
    enabled: true,
    predefined: false,
    sourceTypeId: 17,
    status: "configured",
    properties: [
      p("client_id", "Iv1.8a61f9b3", fixed),
      p("client_secret", fixed ? "*******" : "practice-not-a-real-secret", fixed),
      p("realm", "www.github.com"),
      p("jitEnabled", "true"),
      p("identityLinkingEnabled", "false"),
      p("principalAttribute", "email"),
      p("scopes", "user:email"),
      p("show_end_user", fixed ? "false" : "true"),
      p("show_admin_user", "false"),
    ],
  };
}
