/**
 * Identity sources (GET /v2.0/identitysources, readIdentitySources or manageIdentitySources)
 * joined with their types (GET /v1.0/identitysourcetypes). Property names follow IBM's V2
 * API and "Identity provider instance creation payloads". Values of secret-like properties
 * are never kept: only whether they are masked.
 */

export type SourceCategory = "localregistry" | "saml" | "social" | "oidc" | string;

export interface IdentitySourceView {
  id: string;
  name: string;
  enabled: boolean;
  /** configured | unconfigured */
  status?: string;
  typeId: number;
  providerType: string;
  typeName: string;
  category: SourceCategory;
  realm?: string;
  /** IBM: show_end_user / show_admin_user default to true when not specified. */
  showEndUser: boolean;
  showAdminUser: boolean;
  showEndUserFido?: boolean;
  showEndUserQr?: boolean;
  jit?: boolean;
  linking?: boolean;
  principalAttribute?: string;
  /** Property keys that look like secrets, with whether IBM masked the value. */
  secrets: { key: string; masked: boolean; sensitive: boolean; empty: boolean }[];
  propertyKeys: string[];
}

type Json = Record<string, unknown>;
const SECRET = /secret|password|private|api_?key|client_id/i;
const bool = (v: unknown, dflt?: boolean) => (v === undefined ? dflt : String(v).toLowerCase() === "true");

export function toSourceView(raw: Json, types: Map<number, Json>): IdentitySourceView {
  const props = (Array.isArray(raw.properties) ? raw.properties : []) as Json[];
  const get = (k: string) => props.find((p) => String(p.key).toLowerCase() === k.toLowerCase())?.value;
  const t = types.get(Number(raw.sourceTypeId)) ?? {};
  const secrets = props
    .filter((p) => SECRET.test(String(p.key)))
    .map((p) => {
      const v = String(p.value ?? "");
      return { key: String(p.key), masked: v !== "" && /^\*+$/.test(v), sensitive: p.sensitive === true, empty: v === "" };
    });
  return {
    id: String(raw.id ?? ""),
    name: String(raw.instanceName ?? t.displayName ?? "Identity source"),
    enabled: raw.enabled === true,
    status: raw.status ? String(raw.status) : undefined,
    typeId: Number(raw.sourceTypeId),
    providerType: String(t.providerType ?? "unknown"),
    typeName: String(t.displayName ?? t.providerType ?? `type ${raw.sourceTypeId}`),
    category: String(t.sourceCategory ?? "unknown"),
    realm: (get("realm") as string | undefined) || (t.realmName as string | undefined) || undefined,
    showEndUser: bool(get("show_end_user"), true)!,
    showAdminUser: bool(get("show_admin_user"), true)!,
    showEndUserFido: bool(get("show_end_user_fido")),
    showEndUserQr: bool(get("show_end_user_qr")),
    jit: bool(get("jitEnabled") ?? get("JitEnabled")),
    linking: bool(get("identityLinkingEnabled")),
    principalAttribute: (get("principalAttribute") as string | undefined) || undefined,
    secrets,
    propertyKeys: props.map((p) => String(p.key)),
  };
}

/** Strip values before anything leaves the server: the view above keeps none, this is for raw dumps. */
export function redactSourceJson(raw: Json): Json {
  const props = (Array.isArray(raw.properties) ? raw.properties : []) as Json[];
  return {
    ...raw,
    properties: props.map((p) => (SECRET.test(String(p.key)) || p.sensitive ? { ...p, value: p.value ? "(hidden by Verify Studio)" : "" } : p)),
  };
}
