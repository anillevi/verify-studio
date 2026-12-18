import type {
  ConnectionTestResult,
  OidcDiscoveryDoc,
  TenantProfileStored,
  VerifyApiErrorPayload,
} from "@/lib/types";
import { callLogEnabled, maskBody, maskHeaders, recordCall, recordedFetch } from "@/lib/server/call-log";
import { DEMO_TENANT_HOST } from "@/lib/server/sandbox/urls";
import { normalizeTenantUrl } from "@/lib/utils";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { getSandboxTenant, isSandboxTenantId } from "@/lib/server/sandbox/tenant";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { assertAllowedTenantUrl, validateTenantUrl } from "@/lib/tenant-url";
import {
  assertTenantWritable,
  isTenantWritable,
  safeModeBlockedPayload as serverSafeModeBlockedPayload,
} from "@/lib/server/safe-mode";
import { gateLivePreview, PREVIEW_PATH, type PreviewBody } from "@/lib/server/attrfn-preview";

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
 * Server-authoritative Safe Mode check for mutating routes.
 * Live tenants are read-only unless a time-boxed write unlock is active on the
 * server (see src/lib/server/safe-mode.ts). Client headers are ignored.
 * verifyApiRequest() also enforces this for every non-GET call as a backstop.
 */
export function isSafeModeBlocked(
  tenantIdOrReq: string | null | undefined | Request,
  isDemo: boolean
): boolean {
  if (isDemo) return false;
  const tenantId = typeof tenantIdOrReq === "string" ? tenantIdOrReq : null;
  if (isSandboxTenantId(tenantId)) return false;
  if (!tenantId) return true;
  return !isTenantWritable(tenantId);
}

export function safeModeBlockedPayload(): VerifyApiErrorPayload {
  return serverSafeModeBlockedPayload();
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
 * Attaches IBM Verify's real upstream response headers (including corrid,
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
  const baseUrl = assertAllowedTenantUrl(normalizeTenantUrl(params.tenantUrl));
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
  const res = await recordedFetch(tokenEndpoint, {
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
  const baseUrl = assertAllowedTenantUrl(normalizeTenantUrl(tenantUrl));
  const primary = `${baseUrl}/oidc/endpoint/default/.well-known/openid-configuration`;
  const fallback = `${baseUrl}/v1.0/endpoint/default/.well-known/openid-configuration`;

  const resPrimary = await recordedFetch(primary, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (resPrimary.ok) {
    const discovery = (await resPrimary.json()) as OidcDiscoveryDoc;
    return { discovery, discoveryEndpoint: primary };
  }

  const resFallback = await recordedFetch(fallback, {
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
  const urlCheck = validateTenantUrl(params.tenantUrl);
  if (!urlCheck.ok) {
    return {
      ok: false,
      latencyMs: 0,
      tokenEndpoint: "",
      scopes: [],
      error: { status: 400, messageId: "TENANT_URL_NOT_ALLOWED", messageDescription: urlCheck.reason },
    };
  }
  const baseUrl = urlCheck.url;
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
  return request<T>(tenantId, apiPath, init, false);
}

/**
 * POST /v1.0/attributequery/preview, the one POST allowed on a locked tenant.
 * The preview computes a value and stores nothing, and the gate is re-run here
 * (not only in the route) so no caller can send an expression with side effects.
 */
export async function verifyAttributePreview<T = unknown>(
  tenantId: string,
  body: PreviewBody
): Promise<{ data: T; tenant: TenantProfileStored; status: number; headers: Headers }> {
  const gate = gateLivePreview(body.attribute.function.custom);
  if (!isSandboxTenantId(tenantId) && !gate.ok) {
    const e: VerifyApiErrorPayload = { status: 403, messageId: gate.messageId ?? "VS_ATTRFN_REFUSED", messageDescription: gate.message ?? "Refused." };
    throw e;
  }
  return request<T>(tenantId, PREVIEW_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }, true);
}

async function request<T>(
  tenantId: string,
  apiPath: string,
  init: RequestInit | undefined,
  readOnlyPreview: boolean
): Promise<{ data: T; tenant: TenantProfileStored; status: number; headers: Headers }> {
  // Practice tenant: served in-process by the fake Verify API (never the network).
  if (isSandboxTenantId(tenantId)) {
    const started = performance.now();
    const res = handleSandboxRequest(init?.method, apiPath, init?.body);
    if (callLogEnabled()) {
      recordCall({
        method: (init?.method ?? "GET").toUpperCase(),
        url: `practice-tenant://${DEMO_TENANT_HOST}${apiPath}`,
        status: res.status,
        ms: Math.round(performance.now() - started),
        requestHeaders: { Accept: "application/json", Authorization: "Bearer «practice tenant, no token»" },
        requestBody: maskBody(init?.body as string | undefined),
        responseHeaders: maskHeaders(res.headers),
        responseBody: maskBody(typeof res.data === "string" ? res.data : JSON.stringify(res.data ?? null)),
      });
    }
    if (res.status >= 400) {
      const body = (res.data ?? {}) as Record<string, unknown>;
      const sandboxErr: VerifyApiErrorPayload = {
        status: res.status,
        messageId: String(body.messageId ?? "SANDBOX_ERROR"),
        messageDescription: String(body.messageDescription ?? "Practice tenant error"),
        raw: body,
        upstreamHeaders: extractSafeUpstreamHeaders(res.headers),
      };
      throw sandboxErr;
    }
    return { data: res.data as T, tenant: getSandboxTenant(), status: res.status, headers: res.headers };
  }

  const tenant = await getTenantWithSecret(tenantId);
  if (!tenant) {
    const err: VerifyApiErrorPayload = {
      status: 404,
      messageId: "TENANT_NOT_FOUND",
      messageDescription: `Saved tenant '${tenantId}' was not found.`,
    };
    throw err;
  }

  // Central Safe Mode backstop: no write reaches a live tenant without a server-side unlock.
  if (!(readOnlyPreview && apiPath === PREVIEW_PATH && init?.method === "POST")) assertTenantWritable(tenant.id, init?.method);

  const token = await fetchClientCredentialsToken({
    tenantUrl: tenant.tenantUrl,
    clientId: tenant.clientId,
    clientSecret: tenant.clientSecret,
    cacheKey: tenant.id,
  });

  const url = `${assertAllowedTenantUrl(normalizeTenantUrl(tenant.tenantUrl))}${apiPath.startsWith("/") ? apiPath : `/${apiPath}`}`;
  const res = await recordedFetch(url, {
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
    const retryRes = await recordedFetch(url, {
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

/**
 * Read-only GET that returns the raw bytes (theme .zip downloads, template files).
 * Only GET: there is no raw write path. Practice tenant: served by the fake API.
 */
export async function verifyApiGetBytes(
  tenantId: string,
  apiPath: string,
  accept = "*/*"
): Promise<{ bytes: Uint8Array; contentType: string; status: number }> {
  if (isSandboxTenantId(tenantId)) {
    const res = handleSandboxRequest("GET", apiPath);
    if (res.status >= 400) {
      const body = (res.data ?? {}) as Record<string, unknown>;
      const e: VerifyApiErrorPayload = { status: res.status, messageId: String(body.messageId ?? "SANDBOX_ERROR"), messageDescription: String(body.messageDescription ?? "Practice tenant error") };
      throw e;
    }
    const d = res.data;
    const bytes = d instanceof Uint8Array ? d : new TextEncoder().encode(typeof d === "string" ? d : JSON.stringify(d));
    return { bytes, contentType: res.headers.get("content-type") ?? "application/octet-stream", status: res.status };
  }
  const tenant = await getTenantWithSecret(tenantId);
  if (!tenant) {
    const e: VerifyApiErrorPayload = { status: 404, messageId: "TENANT_NOT_FOUND", messageDescription: `Saved tenant '${tenantId}' was not found.` };
    throw e;
  }
  const url = `${assertAllowedTenantUrl(normalizeTenantUrl(tenant.tenantUrl))}${apiPath.startsWith("/") ? apiPath : `/${apiPath}`}`;
  const go = async (force: boolean) => {
    const token = await fetchClientCredentialsToken({ tenantUrl: tenant.tenantUrl, clientId: tenant.clientId, clientSecret: tenant.clientSecret, cacheKey: tenant.id, forceRefresh: force });
    return recordedFetch(url, { method: "GET", headers: { Accept: accept, Authorization: `Bearer ${token.accessToken}` }, cache: "no-store" });
  };
  let res = await go(false);
  if (res.status === 401) {
    clearCachedToken(tenant.id);
    res = await go(true);
  }
  if (!res.ok) throw await parseVerifyError(res);
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get("content-type") ?? "", status: res.status };
}

/**
 * Both public discovery documents (no credentials). A Verify tenant serves
 * /oauth2/.well-known/openid-configuration (the newer endpoint, used by apps with
 * oidcv3) and /oidc/endpoint/default/... (legacy). They advertise different features.
 */
export async function fetchBothDiscoveryDocs(tenantUrl: string): Promise<{ oauth2?: Record<string, unknown>; legacy?: Record<string, unknown>; urls: { oauth2: string; legacy: string } }> {
  const base = assertAllowedTenantUrl(normalizeTenantUrl(tenantUrl));
  const urls = { oauth2: `${base}/oauth2/.well-known/openid-configuration`, legacy: `${base}/oidc/endpoint/default/.well-known/openid-configuration` };
  const get = async (u: string) => {
    try {
      const r = await recordedFetch(u, { headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
      if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return undefined;
      return (await r.json()) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  };
  const [oauth2, legacy] = await Promise.all([get(urls.oauth2), get(urls.legacy)]);
  return { oauth2, legacy, urls };
}
