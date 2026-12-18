/**
 * Event redaction (Phase 7.5). Live token and sso events carry the issued id_token (a full JWT),
 * token hashes, session ids and grant ids in `data`; FIDO2 events carry authenticator data;
 * failed SAML events carry the assertion. None of that is needed to explain an event, and an
 * id_token is a bearer credential, so it never leaves the server.
 */

type Json = Record<string, unknown>;

/** Keys removed from event data before it is sent to the browser. */
export const SECRET_EVENT_KEYS = new Set([
  "id_token",
  "access_token",
  "refresh_token",
  "at_hash",
  "c_hash",
  "rt_hash",
  "sessionid",
  "uasessionid",
  "grant_id",
  "samlassertion",
  "fido2_authenticatordata",
  "fido2_clientdatajson",
  "fido2_signature",
  "fido2_attestationobject",
  "fido2_publickey",
  "fido2_credentialid",
  "parameters",
  "provider_properties",
]);

const JWT = /\bey[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g;

export interface RedactedData {
  data: Json;
  removed: string[];
}

/** Drops secret keys (recursively) and masks anything that looks like a JWT. */
export function redactEventData(data: unknown): RedactedData {
  const removed = new Set<string>();
  const walk = (v: unknown, depth: number): unknown => {
    if (typeof v === "string") {
      if (JWT.test(v)) {
        JWT.lastIndex = 0;
        removed.add("(token in a value)");
        return v.replace(JWT, "(token hidden by Verify Studio)");
      }
      return v;
    }
    if (Array.isArray(v)) return depth > 4 ? [] : v.map((x) => walk(x, depth + 1));
    if (v && typeof v === "object") {
      if (depth > 4) return {};
      const out: Json = {};
      for (const [k, x] of Object.entries(v as Json)) {
        if (SECRET_EVENT_KEYS.has(k.toLowerCase())) {
          removed.add(k);
          continue;
        }
        out[k] = walk(x, depth + 1);
      }
      return out;
    }
    return v;
  };
  const out = walk(data ?? {}, 0);
  return { data: (out && typeof out === "object" && !Array.isArray(out) ? out : {}) as Json, removed: [...removed].sort() };
}
