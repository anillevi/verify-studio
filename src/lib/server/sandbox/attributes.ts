/**
 * Fake Verify attribute endpoints with functions, served by the offline engine:
 *   GET  /v1.0/attributes/{id}            (readAttributes)
 *   PUT  /v1.0/attributes/{id}            (manageAttributes; 204; datatype, name, sourceType required)
 *   POST /v1.0/attributequery/preview     (manageAttributes; QueryResultBean)
 *   GET  /v1.0/attributefunctions          (the 13 built-in functions a live tenant lists)
 * GET /v1.0/attributes (list) stays in fake-verify-api.ts and includes these.
 */
import { runAttributeFunction, ERR_TEXT, type AttrDatatype, DATATYPES } from "@/lib/attrfn/run";
import type { SandboxState } from "@/lib/server/sandbox/state";
import { practiceUser, type SandboxAttribute } from "@/lib/server/sandbox/attrfn-lab";

type R = { status: number; data: unknown };

/** As listed by a live tenant on 2026-12-17 (name, displayName, description). */
export const BUILTIN_FUNCTIONS = [
  ["uppercase", "Uppercase", "Convert all characters in a string to uppercase."],
  ["lowercase", "Lowercase", "Convert all characters in a string to lowercase."],
  ["base64Encode", "Base64 Encode", "Encode a string using Base64."],
  ["base64Decode", "Base64 Decode", "Decode a Base64-encoded string."],
  ["encodeURI", "Encode URI", "Encodes a URI by replacing certain characters with sequences representing the UTF-8 encoding of the character."],
  ["encodeURIComponent", "Encode URI Component", "Encodes a URI Component by replacing certain characters with sequences representing the UTF-8 encoding of the character."],
  ["decodeURI", "Decode URI", "Decodes a URI previously encoded by encodeURI."],
  ["decodeURIComponent", "Decode URI Component", "Decodes a URI component previously encoded by encodeURIComponent."],
  ["generateUuidIfNull", "Generate UUID if no value is evaluated", "Extract a group of characters matching the regex."],
  ["currentTimeInSeconds", "Current Time (seconds)", "Return the current time in seconds."],
  ["currentTimeInMilliseconds", "Current Time (milliseconds)", "Return the current time in milliseconds."],
  ["sha256", "SHA-256 Hash", "Return the SHA-256 hash of the attribute value."],
  ["sha512", "SHA-512 Hash", "Return the SHA-512 hash of the attribute value."],
].map(([name, displayName, description]) => ({ name, displayName, description }));

const bad = (messageId: string, messageDescription: string, status = 400): R => ({ status, data: { messageId, messageDescription } });

function parseBody(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "string") return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** QueryResultBean, the way a live tenant fills it: name, value, type; or errorCode and error. */
export function previewResult(name: string, expression: string, datatype: AttrDatatype, user: unknown, idsuser: unknown, currentValue: string): Record<string, unknown> {
  const r = runAttributeFunction({ expression, datatype, user, idsuser, currentValue });
  if (r.ok) return { name, value: r.value, type: datatype };
  if (r.phase === "needs-tenant") {
    return { name, errorCode: "SANDBOX_NEEDS_LIVE_TENANT", error: `${r.needsTenant} is not available on the practice tenant. Add a mock response in the playground.` };
  }
  return { name, errorCode: r.errorCode, error: r.message ?? ERR_TEXT[r.errorCode ?? ""], ...(r.errorCode === "CSIBE2760E" ? { type: datatype } : {}) };
}

export function handleAttributeFunctions(s: SandboxState, method: string, seg: string[], rawBody: unknown): R | null {
  if (seg[0] !== "v1.0") return null;
  if (seg[1] === "attributefunctions" && seg.length === 2 && method === "GET") return { status: 200, data: BUILTIN_FUNCTIONS };

  if (seg[1] === "attributequery" && seg[2] === "preview" && method === "POST") {
    const b = parseBody(rawBody);
    const attr = b?.attribute as Record<string, unknown> | undefined;
    if (!attr) return bad("CSIBE2700E", "The attribute is required.");
    const fn = (attr.function ?? {}) as Record<string, unknown>;
    const custom = typeof fn.custom === "string" ? fn.custom : "";
    const dt = (DATATYPES as string[]).includes(String(attr.datatype)) ? (attr.datatype as AttrDatatype) : "string";
    let user = b?.user;
    if (!user && typeof b?.uid === "string") {
      const u = s.directory.users.find((x) => x.id === b.uid);
      if (!u) return bad("CSIBE2701E", `The user ${b.uid} was not found.`, 404);
      user = userFor(s, u.id);
    }
    s.attrFn.previews += 1;
    if (!custom) return { status: 200, data: { name: String(attr.name ?? ""), value: String(attr.value ?? ""), type: dt } };
    return { status: 200, data: previewResult(String(attr.name ?? ""), custom, dt, user ?? {}, b?.idsuser ?? {}, String(attr.value ?? "")) };
  }

  if (seg[1] === "attributes" && seg[2] && seg.length === 3) {
    const a = s.attributes.find((x) => x.id === seg[2]);
    if (!a) return bad("CSIBE2701E", `The attribute ${seg[2]} was not found.`, 404);
    if (method === "GET") return { status: 200, data: a };
    if (method === "PUT") {
      const b = parseBody(rawBody);
      if (!b || typeof b.name !== "string" || typeof b.sourceType !== "string" || typeof b.datatype !== "string") {
        return bad("CSIBE2700E", "datatype, name and sourceType are required.");
      }
      if (!(DATATYPES as string[]).includes(b.datatype)) return bad("CSIBE2700E", `datatype must be one of ${DATATYPES.join(", ")}.`);
      const fn = (b.function ?? {}) as Record<string, unknown>;
      const next: SandboxAttribute = {
        ...a,
        name: b.name,
        description: typeof b.description === "string" ? b.description : a.description,
        datatype: b.datatype as AttrDatatype,
        value: typeof b.value === "string" ? b.value : a.value,
        function: { custom: typeof fn.custom === "string" ? fn.custom : "" },
      };
      Object.assign(a, next);
      s.attrFn.saves += 1;
      return { status: 204, data: null };
    }
  }
  return null;
}

/** The practice user as SCIM for previews (same shape the labs check against). */
export function userFor(s: SandboxState, id: string): Record<string, unknown> | undefined {
  const u = s.directory.users.find((x) => x.id === id);
  return u ? practiceUser(u) : undefined;
}
