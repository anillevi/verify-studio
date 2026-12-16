/**
 * Local API request guard (pure logic, unit-tested).
 *
 * Verify Studio's API routes run on the admin's machine and hold tenant API
 * credentials, so they must only be callable by the Studio UI itself or by an
 * explicitly trusted local process (e.g. the MCP stdio bridge). The guard defends
 * against:
 *   - DNS rebinding         → Host header must be a loopback host.
 *   - Cross-site requests   → Origin / Sec-Fetch-Site must be same-origin loopback.
 *   - "Simple" CSRF POSTs   → bodies must be application/json (forces CORS preflight).
 *   - Non-browser callers   → must present the local API token (x-verify-studio-token).
 */

export const API_TOKEN_HEADER = "x-verify-studio-token";

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface GuardInput {
  method: string;
  pathname: string;
  host: string | null;
  origin: string | null;
  secFetchSite: string | null;
  contentType: string | null;
  contentLength: string | null;
  token: string | null;
  expectedToken: string | null;
}

export type GuardResult = { ok: true } | { ok: false; status: number; messageId: string; reason: string };

/** Paths that a third-party site legitimately navigates the browser to (OAuth redirect). */
const NAVIGATION_ALLOWED_PATHS = new Set(["/api/xray/callback"]);

export function hostnameOf(hostHeader: string): string {
  const h = hostHeader.trim().toLowerCase();
  if (h.startsWith("[")) {
    const end = h.indexOf("]");
    return end > 0 ? h.slice(0, end + 1) : h;
  }
  return h.split(":")[0];
}

export function isLoopbackHost(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  return LOOPBACK_HOSTNAMES.has(hostnameOf(hostHeader));
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return (u.protocol === "http:" || u.protocol === "https:") && LOOPBACK_HOSTNAMES.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function tokensEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function deny(status: number, messageId: string, reason: string): GuardResult {
  return { ok: false, status, messageId, reason };
}

export function evaluateApiRequest(input: GuardInput): GuardResult {
  const method = input.method.toUpperCase();

  // 1. DNS-rebinding protection: only loopback Host headers are served.
  if (!isLoopbackHost(input.host)) {
    return deny(421, "LOCAL_API_HOST_REJECTED", "Verify Studio's local API only answers requests addressed to localhost.");
  }

  const hasValidToken =
    !!input.token && !!input.expectedToken && tokensEqual(input.token, input.expectedToken);

  // 2. Cross-site browser requests are refused (except the OAuth redirect target).
  const crossSite = input.secFetchSite === "cross-site" || input.secFetchSite === "same-site";
  if (input.origin && input.origin !== "null") {
    if (!isLoopbackOrigin(input.origin)) {
      return deny(403, "LOCAL_API_ORIGIN_REJECTED", `Requests from origin ${input.origin} are not allowed.`);
    }
    const hostOfOrigin = (() => {
      try {
        return new URL(input.origin).host.toLowerCase();
      } catch {
        return "";
      }
    })();
    if (input.host && hostOfOrigin !== input.host.toLowerCase()) {
      return deny(403, "LOCAL_API_ORIGIN_REJECTED", "Origin does not match the Verify Studio host.");
    }
  } else if (input.origin === "null") {
    return deny(403, "LOCAL_API_ORIGIN_REJECTED", "Opaque (null) origins are not allowed.");
  }

  if (crossSite && !(SAFE_METHODS.has(method) && NAVIGATION_ALLOWED_PATHS.has(input.pathname))) {
    return deny(403, "LOCAL_API_CROSS_SITE_REJECTED", "Cross-site requests to the local API are not allowed.");
  }

  if (SAFE_METHODS.has(method)) return { ok: true };

  // 3. State-changing requests.
  // Browser callers always send Origin on POST/PUT/PATCH/DELETE; non-browser callers must use the token.
  if (!input.origin && !hasValidToken) {
    return deny(
      401,
      "LOCAL_API_TOKEN_REQUIRED",
      `Non-browser clients must send the local API token in the ${API_TOKEN_HEADER} header (see .verify-workbench/api-token).`
    );
  }

  // 4. Bodies must be JSON so cross-origin "simple requests" (text/plain, form) can never be sent.
  const hasBody = input.contentLength !== null ? input.contentLength !== "0" : !!input.contentType;
  if (method !== "DELETE" || hasBody) {
    const ct = (input.contentType ?? "").toLowerCase();
    if (!ct.startsWith("application/json")) {
      return deny(415, "LOCAL_API_JSON_REQUIRED", "State-changing requests must use Content-Type: application/json.");
    }
  }

  return { ok: true };
}
