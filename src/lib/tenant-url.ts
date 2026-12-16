/**
 * Tenant URL allow-list.
 *
 * Verify Studio sends API client secrets to the tenant's token endpoint, so the
 * tenant base URL must be an IBM Verify SaaS host. Anything else (typos, internal
 * hosts, attacker-supplied URLs) is refused before any network call is made.
 *
 * Built-in allowed host suffixes:
 *   - *.verify.ibm.com       (IBM Verify SaaS)
 *   - *.ice.ibmcloud.com     (legacy IBM Cloud Identity / Verify domain)
 *   - *.ibmcloudsecurity.com (IBM Verify dev/staging/regional tenant domains)
 *
 * Additional hosts (e.g. vanity/custom domains) can be allowed with the env var
 * VERIFY_STUDIO_ALLOWED_TENANT_HOSTS, a comma-separated list of exact hosts or
 * "*.example.com" wildcards.
 */

export const BUILT_IN_TENANT_HOST_PATTERNS = [
  "*.verify.ibm.com",
  "*.ice.ibmcloud.com",
  "*.ibmcloudsecurity.com",
] as const;

export type TenantUrlValidation =
  | { ok: true; url: string; host: string }
  | { ok: false; reason: string };

function parseExtraPatterns(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function hostMatchesPattern(host: string, pattern: string): boolean {
  const h = host.toLowerCase();
  const p = pattern.toLowerCase();
  if (p.startsWith("*.")) {
    const suffix = p.slice(1); // ".verify.ibm.com"
    return h.endsWith(suffix) && h.length > suffix.length;
  }
  return h === p;
}

export function getAllowedTenantHostPatterns(extraRaw?: string): string[] {
  const extra =
    extraRaw ??
    (typeof process !== "undefined" ? process.env?.VERIFY_STUDIO_ALLOWED_TENANT_HOSTS : undefined);
  return [...BUILT_IN_TENANT_HOST_PATTERNS, ...parseExtraPatterns(extra)];
}

/**
 * Validates and normalizes a tenant base URL. Accepts bare hosts
 * ("acme.verify.ibm.com") and full origins ("https://acme.verify.ibm.com/").
 */
export function validateTenantUrl(input: string, extraHostsRaw?: string): TenantUrlValidation {
  const trimmed = (input ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) return { ok: false, reason: "Tenant URL is required." };

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, reason: `"${input}" is not a valid URL.` };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Tenant URL must use https://." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Tenant URL must not contain credentials." };
  }
  if (parsed.port && parsed.port !== "443") {
    return { ok: false, reason: "Tenant URL must not specify a custom port." };
  }
  if ((parsed.pathname && parsed.pathname !== "/") || parsed.search || parsed.hash) {
    return {
      ok: false,
      reason: "Tenant URL must be the base origin only (e.g. https://acme.verify.ibm.com), without a path.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  const patterns = getAllowedTenantHostPatterns(extraHostsRaw);
  if (!patterns.some((p) => hostMatchesPattern(host, p))) {
    return {
      ok: false,
      reason: `Host "${host}" is not an allowed IBM Verify tenant host (${patterns.join(", ")}). Add custom domains via VERIFY_STUDIO_ALLOWED_TENANT_HOSTS.`,
    };
  }

  return { ok: true, url: `https://${host}`, host };
}

/** Throws a Verify-style error payload when the URL is not allowed. */
export function assertAllowedTenantUrl(input: string): string {
  const result = validateTenantUrl(input);
  if (!result.ok) {
    throw {
      status: 400,
      messageId: "TENANT_URL_NOT_ALLOWED",
      messageDescription: result.reason,
    };
  }
  return result.url;
}

/** True when `endpoint` is an https URL on the same host as the tenant base URL. */
export function isEndpointOnTenantHost(endpoint: string, tenantBaseUrl: string): boolean {
  try {
    const e = new URL(endpoint);
    const t = new URL(tenantBaseUrl);
    return e.protocol === "https:" && e.hostname.toLowerCase() === t.hostname.toLowerCase();
  } catch {
    return false;
  }
}
