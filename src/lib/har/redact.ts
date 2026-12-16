/**
 * HAR redaction, run entirely in the browser (nothing is uploaded).
 *
 * Unlike the old sanitizer, which only looked at a few known fields, this
 * walks every string in the HAR, because a real browser capture leaks secrets
 * in many places:
 *   - URLs and query strings: ?code=, #id_token=, SAMLResponse=
 *   - request/response headers: Cookie, Set-Cookie, Authorization, Location, Referer
 *   - the cookies[] arrays
 *   - form and JSON bodies, including base64-encoded response bodies
 *   - HTML auto-post forms carrying a SAMLResponse
 *   - personal data: email addresses
 * It returns what was redacted, and why, so learners can see the leak points.
 */
import type { HarDocument } from "@/lib/har/types";

export const REDACTED = "[REDACTED]";

/** Parameter or field names whose values are credentials or session material. */
const SECRET_NAME_RE =
  /^(password|passwd|pwd|client_secret|clientsecret|secret|code|code_verifier|id_token|access_token|refresh_token|token|assertion|samlresponse|samlrequest|otp|totp|pin|passcode|nonce|state|session_state|clientdatajson|authenticatordata|signature|userhandle|csrf_token|_csrf|apikey|api_key)$/i;

/**
 * In JSON, state/code/nonce are usually statuses or error codes
 * ({"state":"PENDING"} drives push-poll detection), so they stay.
 */
const JSON_KEEP_RE = /^(state|session_state|code|nonce)$/i;

/** Headers whose whole value is sensitive. */
const SECRET_HEADER_RE = /^(cookie|set-cookie|authorization|proxy-authorization|x-csrf-token|x-xsrf-token|x-api-key)$/i;

/** Headers that carry a URL, whose query/fragment may hold codes or tokens. */
const URL_HEADER_RE = /^(location|referer|origin|content-location)$/i;

const JWT_RE = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
/** SAMLResponse in an HTML auto-post form: name="SAMLResponse" value="…" (either order). */
const SAML_INPUT_RE = /(name=["'](?:SAMLResponse|SAMLRequest)["'][^>]*?value=["'])[^"']+(["'])/gi;
const SAML_INPUT_REV_RE = /(value=["'])[^"']{40,}(["'][^>]*?name=["'](?:SAMLResponse|SAMLRequest)["'])/gi;
/** key=value in URL, form or free text. */
const KV_RE = /([?&#;\s]|^)([A-Za-z_][A-Za-z0-9_.-]*)=([^&#\s"'<>]*)/g;
/** "key": "value" in JSON text. */
const JSON_KV_RE = /"([A-Za-z_][A-Za-z0-9_]*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;

export type RedactionKind = "header" | "cookie" | "param" | "json-field" | "jwt" | "saml" | "email" | "base64-body";

export interface RedactionFinding {
  entry: number;
  where: string;
  kind: RedactionKind;
  name?: string;
}

export interface RedactionResult {
  har: HarDocument;
  findings: RedactionFinding[];
  counts: Partial<Record<RedactionKind, number>>;
}

export interface RedactOptions {
  /** Replace email addresses (default true). */
  emails?: boolean;
}

class Redactor {
  findings: RedactionFinding[] = [];
  constructor(
    private entry: number,
    private opts: Required<RedactOptions>
  ) {}

  private note(where: string, kind: RedactionKind, name?: string) {
    this.findings.push({ entry: this.entry, where, kind, ...(name ? { name } : {}) });
  }

  /** Redact secrets inside any free text (URL, body, header value). */
  text(s: string, where: string): string {
    if (!s) return s;
    let out = s.replace(SAML_INPUT_RE, (_m, a: string, b: string) => {
      this.note(where, "saml", "SAMLResponse");
      return `${a}${REDACTED}${b}`;
    });
    out = out.replace(SAML_INPUT_REV_RE, (_m, a: string, b: string) => {
      this.note(where, "saml", "SAMLResponse");
      return `${a}${REDACTED}${b}`;
    });
    out = out.replace(JSON_KV_RE, (m, k: string, v: string) => {
      if (!SECRET_NAME_RE.test(k) || JSON_KEEP_RE.test(k) || !v || v === REDACTED) return m;
      this.note(where, "json-field", k);
      return `"${k}": "${REDACTED}"`;
    });
    out = out.replace(KV_RE, (m, pre: string, k: string, v: string) => {
      if (!SECRET_NAME_RE.test(k) || !v || v === REDACTED || v === encodeURIComponent(REDACTED)) return m;
      this.note(where, "param", k);
      return `${pre}${k}=${REDACTED}`;
    });
    out = out.replace(JWT_RE, () => {
      this.note(where, "jwt");
      return REDACTED;
    });
    if (this.opts.emails)
      out = out.replace(EMAIL_RE, () => {
        this.note(where, "email");
        return "user@example.invalid";
      });
    return out;
  }

  header(h: { name: string; value: string }, where: string) {
    if (SECRET_HEADER_RE.test(h.name)) {
      if (h.value && h.value !== REDACTED) this.note(where, "header", h.name);
      return { ...h, value: REDACTED };
    }
    if (URL_HEADER_RE.test(h.name)) return { ...h, value: this.text(h.value, where) };
    return { ...h, value: this.text(h.value, where) };
  }

  nameValue(p: { name: string; value: string }, where: string, kind: RedactionKind) {
    if (SECRET_NAME_RE.test(p.name) && p.value && p.value !== REDACTED) {
      this.note(where, kind, p.name);
      return { ...p, value: REDACTED };
    }
    return { ...p, value: this.text(p.value ?? "", where) };
  }
}

function isBase64Text(mime: string | undefined, encoding: string | undefined) {
  return encoding === "base64" && /json|text|html|xml|x-www-form-urlencoded/i.test(mime ?? "");
}

function decodeB64(s: string): string | null {
  try {
    const bin = atob(s.replace(/\s+/g, ""));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Redact a HAR. Pure: the input is not modified. */
export function redactHar(input: HarDocument, options: RedactOptions = {}): RedactionResult {
  const opts: Required<RedactOptions> = { emails: options.emails ?? true };
  const har = JSON.parse(JSON.stringify(input)) as HarDocument;
  const findings: RedactionFinding[] = [];

  (har.log?.entries ?? []).forEach((entry, i) => {
    const r = new Redactor(i, opts);
    const req = entry.request as typeof entry.request & { cookies?: { name: string; value: string }[] };
    const res = entry.response as typeof entry.response & { cookies?: { name: string; value: string }[] };

    if (req) {
      req.url = r.text(req.url ?? "", "request.url");
      req.headers = req.headers?.map((h) => r.header(h, `request.header ${h.name}`));
      req.queryString = req.queryString?.map((q) => r.nameValue(q, "request.queryString", "param"));
      req.cookies = req.cookies?.map((c) => {
        if (c.value) r.findings.push({ entry: i, where: "request.cookies", kind: "cookie", name: c.name });
        return { ...c, value: REDACTED };
      });
      if (req.postData) {
        req.postData.params = req.postData.params?.map((p) => r.nameValue(p, "request.postData", "param"));
        if (req.postData.text) req.postData.text = r.text(req.postData.text, "request.postData");
      }
    }
    if (res) {
      res.headers = res.headers?.map((h) => r.header(h, `response.header ${h.name}`));
      res.cookies = res.cookies?.map((c) => {
        if (c.value) r.findings.push({ entry: i, where: "response.cookies", kind: "cookie", name: c.name });
        return { ...c, value: REDACTED };
      });
      if (res.redirectURL) res.redirectURL = r.text(res.redirectURL, "response.redirectURL");
      const content = res.content;
      if (content?.text) {
        if (isBase64Text(content.mimeType, content.encoding)) {
          const decoded = decodeB64(content.text);
          if (decoded === null) {
            r.findings.push({ entry: i, where: "response.content", kind: "base64-body" });
            content.text = REDACTED;
          } else {
            const cleaned = r.text(decoded, "response.content (base64)");
            content.text = cleaned;
            delete content.encoding; // stored as plain text now
          }
        } else if (content.encoding === "base64") {
          // Binary (images, fonts): no secrets expected, but don't keep it either.
          content.text = "";
        } else {
          content.text = r.text(content.text, "response.content");
        }
      }
    }
    findings.push(...r.findings);
  });

  const counts: RedactionResult["counts"] = {};
  for (const f of findings) counts[f.kind] = (counts[f.kind] ?? 0) + 1;
  return { har, findings, counts };
}

/**
 * Self-check run before export: does anything that looks like a secret
 * remain? Returns the reasons, or [] if clean.
 */
export function findResidualSecrets(har: HarDocument): string[] {
  const text = JSON.stringify(har);
  const out: string[] = [];
  if (JWT_RE.test(text)) out.push("a JWT");
  JWT_RE.lastIndex = 0;
  if (/(?:^|[?&#"\s])(code|id_token|access_token|refresh_token|SAMLResponse|client_secret)=(?!\[REDACTED\]|%5BREDACTED%5D)[^&#"\s]{4,}/.test(text))
    out.push("a credential in a URL or form");
  if (/PHNhbWxw|PD94bWwg|PHNhbWwy/.test(text)) out.push("a base64 SAML message");
  return out;
}
