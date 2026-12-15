import type {
  ConnectionTestResult,
  OidcDiscoveryDoc,
  TenantProfileStored,
  VerifyApiErrorPayload,
} from "@/lib/types";
import { normalizeTenantUrl } from "@/lib/utils";
import { getTenantWithSecret } from "@/lib/server/tenant-store";

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
  scopes: string[];
  expiresIn: number;
}

const REFRESH_BUFFER_MS = 60_000; // Refresh 60 seconds before expiry

const globalTokenCache = globalThis as unknown as {
  __verifyStudioTokenCache?: Map<string, CachedToken>;
};

function getTokenCache(): Map<string, CachedToken> {
  if (!globalTokenCache.__verifyStudioTokenCache) {
    globalTokenCache.__verifyStudioTokenCache = new Map();
  }
  return globalTokenCache.__verifyStudioTokenCache;
}

export function clearCachedToken(tenantId: string): void {
  getTokenCache().delete(tenantId);
}

/**
 * Server-side Safe Mode guardrail for all mutating Verify API routes.
 * Blocks writes on live tenants when the user has Read-Only Safe Mode armed.
 */
export function isSafeModeBlocked(req: Request, isDemo: boolean): boolean {
  if (isDemo) return false;
  return req.headers.get("x-verify-safe-mode") === "true";
}

export function safeModeBlockedPayload(): VerifyApiErrorPayload {
  return {
    status: 403,
    messageId: "SAFE_MODE_READ_ONLY",
    messageDescription:
      "Read-Only Safe Mode is active for this live tenant. Unlock Safe Mode in the top bar before mutating tenant configuration.",
  };
}

const REDACTED_UPSTREAM_HEADER_RE = /^(set-cookie|cookie|authorization|proxy-authorization)$/i;
const SKIP_PROXY_HEADER_RE = /^(transfer-encoding|content-encoding|content-length|connection|keep-alive)$/i;

export function extractSafeUpstreamHeaders(headers?: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (SKIP_PROXY_HEADER_RE.test(lower)) return;
    out[lower] = REDACTED_UPSTREAM_HEADER_RE.test(lower) ? "[REDACTED]" : value;
  });
  return out;
}

/**
 * Attaches IBM Security Verify's real upstream response headers (including corrid,
 * x-global-transaction-id, x-ratelimit-*, etc.) so the Cmd+J Activity Inspector
 * displays upstream Verify headers rather than Next.js proxy headers.
 */
export function buildVerifyProxyResponseHeaders(
  upstreamLabel: string,
  upstreamHeaders?: Headers | Record<string, string>
): Record<string, string> {
  const map =
    upstreamHeaders instanceof Headers
      ? extractSafeUpstreamHeaders(upstreamHeaders)
      : upstreamHeaders ?? {};

  const out: Record<string, string> = {
    "x-verify-upstream": upstreamLabel,
  };

  if (Object.keys(map).length > 0) {
    out["x-verify-upstream-headers"] = JSON.stringify(map);
    const corr =
      map["corrid"] ||
      map["x-correlation-id"] ||
      map["x-global-transaction-id"] ||
      map["x-request-id"];
    if (corr) {
      out["corrid"] = corr;
    }
  }
  return out;
}

export async function parseVerifyError(
  response: Response
): Promise<VerifyApiErrorPayload> {
  const status = response.status;
  const upstreamHeaders = extractSafeUpstreamHeaders(response.headers);
  let raw: unknown = null;
  let text = "";
  try {
    text = await response.text();
    raw = JSON.parse(text);
  } catch {
    raw = text || null;
  }

  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const messageId =
      typeof obj.messageId === "string"
        ? obj.messageId
        : typeof obj.error === "string"
          ? obj.error
          : undefined;
    let messageDescription =
      typeof obj.messageDescription === "string"
        ? obj.messageDescription
        : typeof obj.error_description === "string"
          ? obj.error_description
          : typeof obj.detail === "string"
            ? obj.detail
            : typeof obj.message === "string"
              ? obj.message
              : "";

    if (!messageDescription && Array.isArray(obj.errors) && obj.errors.length > 0) {
      messageDescription = obj.errors
        .map((e) =>
          typeof e === "object" && e !== null
            ? String(
                (e as Record<string, unknown>).messageDescription ??
                  (e as Record<string, unknown>).message ??
                  JSON.stringify(e)
              )
            : String(e)
        )
        .join("; ");
    }

    if (!messageDescription) {
      messageDescription = `IBM Verify returned HTTP ${status}: ${JSON.stringify(obj).slice(0, 320)}`;
    }
    return { status, messageId, messageDescription, raw, upstreamHeaders };
  }

  return {
    status,
    messageDescription: text
      ? `HTTP ${status}: ${text.slice(0, 320)}`
      : `IBM Verify returned HTTP ${status} ${response.statusText}`,
    raw: raw ?? {
      status,
      statusText: response.statusText,
      contentType: response.headers.get("content-type"),
      emptyBody: !text,
    },
    upstreamHeaders,
  };
}

export async function fetchClientCredentialsToken(params: {
  tenantUrl: string;
  clientId: string;
  clientSecret: string;
  cacheKey?: string;
  forceRefresh?: boolean;
}): Promise<{
  accessToken: string;
  scopes: string[];
  expiresIn: number;
  latencyMs: number;
  tokenEndpoint: string;
  upstreamHeaders?: Record<string, string>;
}> {
  const baseUrl = normalizeTenantUrl(params.tenantUrl);
  const tokenEndpoint = `${baseUrl}/v1.0/endpoint/default/token`;

  if (params.cacheKey && !params.forceRefresh) {
    const cached = getTokenCache().get(params.cacheKey);
    if (cached && cached.expiresAtMs - Date.now() > REFRESH_BUFFER_MS) {
      return {
        accessToken: cached.accessToken,
        scopes: cached.scopes,
        expiresIn: Math.max(0, Math.floor((cached.expiresAtMs - Date.now()) / 1000)),
        latencyMs: 0,
        tokenEndpoint,
      };
    }
  }

  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: params.clientId,
    client_secret: params.clientSecret,
  });

  const started = performance.now();
  const res = await fetch(tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
    cache: "no-store",
  });
  const latencyMs = Math.round(performance.now() - started);

  if (!res.ok) {
    const err = await parseVerifyError(res);
    throw err;
  }

  const json = (await res.json()) as {
    access_token: string;
    expires_in?: number;
    scope?: string;
  };

  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 7200;
  const scopes =
    typeof json.scope === "string" && json.scope.trim().length > 0
      ? json.scope.trim().split(/\s+/)
      : [];

  if (params.cacheKey) {
    getTokenCache().set(params.cacheKey, {
      accessToken: json.access_token,
      expiresAtMs: Date.now() + expiresIn * 1000,
      scopes,
      expiresIn,
    });
  }

  return {
    accessToken: json.access_token,
    scopes,
    expiresIn,
    latencyMs,
    tokenEndpoint,
    upstreamHeaders: extractSafeUpstreamHeaders(res.headers),
  };
}

export async function fetchOidcDiscovery(tenantUrl: string): Promise<{
  discovery: OidcDiscoveryDoc;
  discoveryEndpoint: string;
}> {
  const baseUrl = normalizeTenantUrl(tenantUrl);
  const primary = `${baseUrl}/oidc/endpoint/default/.well-known/openid-configuration`;
  const fallback = `${baseUrl}/v1.0/endpoint/default/.well-known/openid-configuration`;

  const resPrimary = await fetch(primary, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (resPrimary.ok) {
    const discovery = (await resPrimary.json()) as OidcDiscoveryDoc;
    return { discovery, discoveryEndpoint: primary };
  }

  const resFallback = await fetch(fallback, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (resFallback.ok) {
    const discovery = (await resFallback.json()) as OidcDiscoveryDoc;
    return { discovery, discoveryEndpoint: fallback };
  }

  throw await parseVerifyError(resPrimary);
}

export async function testVerifyTenantConnection(params: {
  tenantUrl: string;
  clientId: string;
  clientSecret: string;
  cacheKey?: string;
}): Promise<ConnectionTestResult & { upstreamHeaders?: Record<string, string> }> {
  const baseUrl = normalizeTenantUrl(params.tenantUrl);
  const tokenEndpoint = `${baseUrl}/v1.0/endpoint/default/token`;
  const started = performance.now();

  try {
    const tokenRes = await fetchClientCredentialsToken({
      tenantUrl: baseUrl,
      clientId: params.clientId,
      clientSecret: params.clientSecret,
      cacheKey: params.cacheKey,
      forceRefresh: true,
    });

    let discovery: OidcDiscoveryDoc | undefined;
    let discoveryEndpoint: string | undefined;
    try {
      const disc = await fetchOidcDiscovery(baseUrl);
      discovery = disc.discovery;
      discoveryEndpoint = disc.discoveryEndpoint;
    } catch {
      // Token succeeded even if OIDC discovery is restricted
    }

    return {
      ok: true,
      latencyMs: Math.round(performance.now() - started),
      tokenEndpoint: tokenRes.tokenEndpoint,
      discoveryEndpoint,
      scopes: tokenRes.scopes,
      tokenExpiresIn: tokenRes.expiresIn,
      discovery,
      upstreamHeaders: tokenRes.upstreamHeaders,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - started);
    if (err && typeof err === "object" && "status" in err && "messageDescription" in err) {
      const apiErr = err as VerifyApiErrorPayload;
      return {
        ok: false,
        latencyMs,
        tokenEndpoint,
        scopes: [],
        error: apiErr,
        upstreamHeaders: apiErr.upstreamHeaders,
      };
    }
    return {
      ok: false,
      latencyMs,
      tokenEndpoint,
      scopes: [],
      error: {
        status: 502,
        messageId: "NETWORK_ERROR",
        messageDescription:
          err instanceof Error
            ? `Could not reach IBM Verify tenant: ${err.message}`
            : "Network error contacting IBM Verify tenant",
      },
    };
  }
}

export async function verifyApiRequest<T = unknown>(
  tenantId: string,
  apiPath: string,
  init?: RequestInit
): Promise<{ data: T; tenant: TenantProfileStored; status: number; headers: Headers }> {
  const tenant = await getTenantWithSecret(tenantId);
  if (!tenant) {
    const err: VerifyApiErrorPayload = {
      status: 404,
      messageId: "TENANT_NOT_FOUND",
      messageDescription: `Saved tenant '${tenantId}' was not found.`,
    };
    throw err;
  }

  const token = await fetchClientCredentialsToken({
    tenantUrl: tenant.tenantUrl,
    clientId: tenant.clientId,
    clientSecret: tenant.clientSecret,
    cacheKey: tenant.id,
  });

  const url = `${normalizeTenantUrl(tenant.tenantUrl)}${apiPath.startsWith("/") ? apiPath : `/${apiPath}`}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token.accessToken}`,
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  // Retry once on 401 in case token was revoked early
  if (res.status === 401) {
    clearCachedToken(tenant.id);
    const fresh = await fetchClientCredentialsToken({
      tenantUrl: tenant.tenantUrl,
      clientId: tenant.clientId,
      clientSecret: tenant.clientSecret,
      cacheKey: tenant.id,
      forceRefresh: true,
    });
    const retryRes = await fetch(url, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        Authorization: `Bearer ${fresh.accessToken}`,
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
    if (!retryRes.ok) {
      throw await parseVerifyError(retryRes);
    }
    const retryData = (await retryRes.json().catch(() => ({}))) as T;
    return { data: retryData, tenant, status: retryRes.status, headers: retryRes.headers };
  }

  if (!res.ok) {
    throw await parseVerifyError(res);
  }

  const data = (await res.json().catch(() => ({}))) as T;
  return { data, tenant, status: res.status, headers: res.headers };
}
