import type { ApiActivityEntry } from "@/lib/types";

type ActivityListener = (entry: ApiActivityEntry) => void;

const listeners = new Set<ActivityListener>();

const SENSITIVE_HEADER_RE = /^(authorization|cookie|set-cookie|proxy-authorization|x-api-key)$/i;
const SENSITIVE_JSON_KEY_RE =
  /^(clientSecret|client_secret|password|passwd|codeVerifier|code_verifier|refreshToken|refresh_token)$/i;

const MAX_BODY_CHARS = 24_000;

export function subscribeApiActivity(listener: ActivityListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitApiActivity(entry: ApiActivityEntry): void {
  for (const fn of listeners) {
    try {
      fn(entry);
    } catch {
      // Ignore subscriber errors
    }
  }
}

function redactHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key] = SENSITIVE_HEADER_RE.test(key) ? "[REDACTED]" : value;
  });
  return out;
}

function deepRedactJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(deepRedactJson);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_JSON_KEY_RE.test(k) && typeof v === "string" && v.length > 0) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = deepRedactJson(v);
      }
    }
    return out;
  }
  return value;
}

function formatAndRedactBody(raw?: string | null): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  let formatted = raw;
  try {
    const parsed = JSON.parse(raw);
    formatted = JSON.stringify(deepRedactJson(parsed), null, 2);
  } catch {
    formatted = raw.replace(
      /(client_secret|clientSecret|password|code_verifier)=([^&\s]+)/gi,
      "$1=[REDACTED]"
    );
  }
  if (formatted.length > MAX_BODY_CHARS) {
    return `${formatted.slice(0, MAX_BODY_CHARS)}\n… [truncated at ${MAX_BODY_CHARS.toLocaleString()} chars]`;
  }
  return formatted;
}

export interface StudioFetchOptions extends RequestInit {
  /** Human-readable IBM Verify upstream operation label for the Activity Drawer */
  verifyLabel?: string;
  /** Whether the request mutates tenant state (blocked when Safe Mode is enabled) */
  mutatesTenant?: boolean;
  /** Current Safe Mode state */
  safeMode?: boolean;
  /** Whether Demo Mode is active */
  demoMode?: boolean;
  /** Tenant display label */
  tenantLabel?: string;
}

/**
 * Instrumented fetch wrapper used across all Verify Studio modules.
 * Automatically propagates Safe Mode headers and captures sanitized request/response
 * headers & bodies for the global API Activity Drawer (Cmd+J).
 */
export async function studioFetch(
  input: string,
  options: StudioFetchOptions = {}
): Promise<Response> {
  const {
    verifyLabel,
    mutatesTenant,
    safeMode,
    demoMode,
    tenantLabel,
    headers,
    ...rest
  } = options;

  const method = (rest.method ?? "GET").toUpperCase();
  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has("accept")) {
    mergedHeaders.set("accept", "application/json");
  }
  if (safeMode) {
    mergedHeaders.set("x-verify-safe-mode", "true");
  }

  const requestHeaders = redactHeaders(mergedHeaders);
  const requestBody =
    typeof rest.body === "string" ? formatAndRedactBody(rest.body) : undefined;

  const started = performance.now();
  try {
    const res = await fetch(input, {
      ...rest,
      headers: mergedHeaders,
    });
    const durationMs = Math.round(performance.now() - started);

    const upstreamPath =
      res.headers.get("x-verify-upstream") || verifyLabel || input.split("?")[0];

    // Prefer real IBM Security Verify upstream response headers (corrid, x-ratelimit-*, etc.)
    // when forwarded by our proxy; fall back to local proxy headers for Demo/local routes.
    let responseHeaders = redactHeaders(res.headers);
    const upstreamRaw = res.headers.get("x-verify-upstream-headers");
    if (upstreamRaw) {
      try {
        const parsed = JSON.parse(upstreamRaw) as Record<string, string>;
        if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
          responseHeaders = parsed;
        }
      } catch {}
    }

    let responseBody: string | undefined;
    try {
      const clonedText = await res.clone().text();
      responseBody = formatAndRedactBody(clonedText);
    } catch {
      // Ignore unreadable body streams
    }

    emitApiActivity({
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      method,
      endpoint: upstreamPath,
      localRoute: input.split("?")[0],
      requestUrl: input,
      requestHeaders,
      requestBody,
      status: res.status,
      statusText: res.statusText,
      responseHeaders,
      responseBody,
      durationMs,
      ok: res.ok,
      isDemo: Boolean(demoMode),
      tenantLabel: tenantLabel || (demoMode ? "Demo Tenant" : "Active Tenant"),
      mutatesTenant: Boolean(mutatesTenant),
    });

    return res;
  } catch (err) {
    const durationMs = Math.round(performance.now() - started);
    emitApiActivity({
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      method,
      endpoint: verifyLabel || input.split("?")[0],
      localRoute: input.split("?")[0],
      requestUrl: input,
      requestHeaders,
      requestBody,
      status: 0,
      responseHeaders: {},
      durationMs,
      ok: false,
      isDemo: Boolean(demoMode),
      tenantLabel: tenantLabel || (demoMode ? "Demo Tenant" : "Active Tenant"),
      mutatesTenant: Boolean(mutatesTenant),
      errorSummary: err instanceof Error ? err.message : "Network error",
    });
    throw err;
  }
}
