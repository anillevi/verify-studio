/**
 * Verify call recorder (for test reports).
 *
 * Off unless VERIFY_STUDIO_CALL_LOG=1. When on, every request Verify Studio makes to a
 * live Verify tenant (token, discovery and API calls) is kept in a ring buffer in server
 * memory, with method, URL, status, timing, request and response headers and bodies.
 * The live E2E suite reads it through GET /api/test/calls and attaches it to the HTML
 * report.
 *
 * Masking is not optional: Authorization, cookies, client_secret, access/refresh/id
 * tokens, passwords and other secret-looking fields are replaced before anything is
 * stored, so the buffer never holds a credential. Bodies are capped at 64 KB.
 */

export interface RecordedCall {
  seq: number;
  at: string;
  method: string;
  url: string;
  status: number;
  ms: number;
  requestHeaders: Record<string, string>;
  requestBody?: string;
  responseHeaders: Record<string, string>;
  responseBody?: string;
  error?: string;
}

const MAX_CALLS = 5000;
const MAX_BODY = 64 * 1024;
const MASK = "«masked»";

const SECRET_HEADER = /^(authorization|cookie|set-cookie|proxy-authorization|x-api-key|x-verify-studio-token)$/i;
const SECRET_KEY =
  /^(client_?secret|password|passwd|pwd|secret|access_?token|refresh_?token|id_?token|token|assertion|client_assertion|code_verifier|code|private_?key|otp|passcode|pin|apikey|api_?key|samlresponse|cookie)$/i;

const g = globalThis as unknown as { __vsCallLog?: { seq: number; calls: RecordedCall[] } };

export function callLogEnabled(): boolean {
  return process.env.VERIFY_STUDIO_CALL_LOG === "1";
}

function store() {
  if (!g.__vsCallLog) g.__vsCallLog = { seq: 0, calls: [] };
  return g.__vsCallLog;
}

export function maskHeaders(h: Headers | Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!h) return out;
  const entries = h instanceof Headers ? [...h.entries()] : Object.entries(h);
  for (const [k, v] of entries) {
    if (SECRET_HEADER.test(k)) {
      const scheme = /^(Bearer|Basic|DPoP)\s/i.exec(String(v))?.[1];
      out[k] = scheme ? `${scheme} ${MASK}` : MASK;
    } else out[k] = String(v);
  }
  return out;
}

function maskJson(v: unknown, depth = 0): unknown {
  if (depth > 12) return v;
  if (Array.isArray(v)) return v.map((x) => maskJson(x, depth + 1));
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      o[k] = SECRET_KEY.test(k) && x !== null && x !== "" && typeof x !== "boolean" ? MASK : maskJson(x, depth + 1);
    }
    return o;
  }
  // JWT-looking strings anywhere (e.g. a token inside an event payload).
  if (typeof v === "string" && /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/.test(v)) return MASK;
  return v;
}

/** Masks a request or response body: JSON, form-encoded, or plain text. */
export function maskBody(body: unknown, contentType = ""): string | undefined {
  if (body === undefined || body === null || body === "") return undefined;
  let text: string;
  if (typeof body === "string") text = body;
  else if (body instanceof URLSearchParams) text = body.toString();
  else if (body instanceof Uint8Array || body instanceof ArrayBuffer) return `«${(body as ArrayBuffer).byteLength} bytes, binary»`;
  else text = String(body);

  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      text = JSON.stringify(maskJson(JSON.parse(trimmed)), null, 2);
    } catch {
      /* not JSON after all */
    }
  } else if (/x-www-form-urlencoded/i.test(contentType) || /^[\w.%-]+=[^&]*(&[\w.%-]+=[^&]*)*$/.test(trimmed)) {
    const p = new URLSearchParams(trimmed);
    for (const k of [...p.keys()]) if (SECRET_KEY.test(k)) p.set(k, MASK);
    text = p.toString();
  }
  text = text.replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, MASK);
  return text.length > MAX_BODY ? `${text.slice(0, MAX_BODY)}\n«truncated, ${text.length} chars»` : text;
}

/** Masks secrets in a URL's query string (e.g. ?code=…, ?access_token=…). */
export function maskUrl(url: string): string {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (SECRET_KEY.test(k)) u.searchParams.set(k, MASK);
    return u.toString();
  } catch {
    return url;
  }
}

export function recordCall(c: Omit<RecordedCall, "seq" | "at">) {
  if (!callLogEnabled()) return;
  const s = store();
  s.seq += 1;
  s.calls.push({ seq: s.seq, at: new Date().toISOString(), ...c });
  if (s.calls.length > MAX_CALLS) s.calls.splice(0, s.calls.length - MAX_CALLS);
}

export function listCalls(sinceSeq = 0): RecordedCall[] {
  return store().calls.filter((c) => c.seq > sinceSeq);
}

export function lastSeq(): number {
  return store().seq;
}

export function clearCalls() {
  store().calls = [];
}

/**
 * fetch() that records the exchange when the call log is on. The response body is read
 * from a clone, so callers consume the original as usual.
 */
export async function recordedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!callLogEnabled()) return fetch(input, init);
  const started = performance.now();
  const method = (init.method ?? "GET").toUpperCase();
  const reqHeaders = maskHeaders(init.headers as Record<string, string> | undefined);
  const reqBody = maskBody(init.body, reqHeaders["Content-Type"] ?? reqHeaders["content-type"] ?? "");
  try {
    const res = await fetch(input, init);
    const ms = Math.round(performance.now() - started);
    const ct = res.headers.get("content-type") ?? "";
    let resBody: string | undefined;
    try {
      resBody = /json|text|xml|html|javascript|css/i.test(ct) || ct === ""
        ? maskBody(await res.clone().text(), ct)
        : `«${ct}, binary»`;
    } catch {
      resBody = "«body unreadable»";
    }
    recordCall({ method, url: maskUrl(input), status: res.status, ms, requestHeaders: reqHeaders, requestBody: reqBody, responseHeaders: maskHeaders(res.headers), responseBody: resBody });
    return res;
  } catch (err) {
    recordCall({ method, url: maskUrl(input), status: 0, ms: Math.round(performance.now() - started), requestHeaders: reqHeaders, requestBody: reqBody, responseHeaders: {}, error: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}
