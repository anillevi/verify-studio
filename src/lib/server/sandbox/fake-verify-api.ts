/**
 * In-process fake of the IBM Verify REST API, backed by the practice-tenant
 * state. It returns the same JSON shapes the real tenant returns, so route
 * handlers run their normal (live) mapping code for the practice tenant too.
 *
 * Only the endpoints Verify Studio calls are modelled. Anything else returns
 * 404 like an unknown path on a real tenant. Error messageIds are prefixed
 * SANDBOX_ so they are never mistaken for real IBM Verify error codes.
 */
import { factorDeletePath } from "@/lib/mfa/rescue-policy";
import { buildDemoAuditEvents, DEMO_DIRECTORY_ATTRIBUTES } from "@/lib/server/demo-crypto";
import { handleApiClients } from "@/lib/server/sandbox/api-clients";
import { handleApplications } from "@/lib/server/sandbox/applications";
import { handleFlows } from "@/lib/server/sandbox/flows";
import { handleAttributeFunctions } from "@/lib/server/sandbox/attributes";
import { handleThemes } from "@/lib/server/sandbox/themes";
import { handlePolicies } from "@/lib/server/sandbox/policy-api";
import { handleIdentitySources } from "@/lib/server/sandbox/idsource-api";
import { handleLifecycle } from "@/lib/server/sandbox/lifecycle-api";
import { handlePrivacy } from "@/lib/server/sandbox/privacy-api";
import { parseQuotedList } from "@/lib/events/catalog";
import { fido2RelyingPartiesResponse } from "@/lib/server/sandbox/fido2";
import { matchesScimFilter, normalizeScimPage, parseScimFilter } from "@/lib/directory/scim-filter";
export { appToVerifyRecord } from "@/lib/server/sandbox/applications";
import type { DirectoryUserSummary, MfaFactorRecord } from "@/lib/server/verify-scim";
import {
  getSandboxState,
  type SandboxState,
} from "@/lib/server/sandbox/state";

export interface SandboxResponse {
  status: number;
  data: unknown;
  headers: Headers;
}

type Json = Record<string, unknown>;

const IBM_USER = "urn:ietf:params:scim:schemas:extension:ibm:2.0:User";
const ENT_USER = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";
const IBM_GROUP = "urn:ietf:params:scim:schemas:extension:ibm:2.0:Group";

function ok(s: SandboxState, data: unknown, status = 200, extra: Record<string, string> = {}): SandboxResponse {
  return {
    status,
    data,
    headers: new Headers({
      "content-type": "application/json",
      "x-verify-sandbox-scenario": s.scenarioId,
      ...extra,
    }),
  };
}

function err(s: SandboxState, status: number, messageId: string, messageDescription: string): SandboxResponse {
  return ok(s, { messageId, messageDescription }, status);
}

const truthy = (v: unknown) => v === true || v === "true" || v === 1;

// ---------- Directory (SCIM) ----------

export function userToScim(u: DirectoryUserSummary): Json {
  return {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:User", IBM_USER, ENT_USER],
    id: u.id,
    userName: u.userName,
    displayName: u.displayName,
    name: { givenName: u.givenName, familyName: u.familyName },
    emails: u.email ? [{ value: u.email, type: "work", primary: true }] : [],
    phoneNumbers: u.phoneNumber ? [{ value: u.phoneNumber, type: "work" }] : [],
    active: u.active,
    title: u.title,
    groups: u.groups.map((g) => ({ value: g.id, displayName: g.displayName })),
    [IBM_USER]: {
      realm: u.realm,
      userCategory: u.userCategory,
      pwdChangedTime: u.pwdChangedTime,
      ...(u.pwdAccountLockedTime ? { pwdAccountLockedTime: u.pwdAccountLockedTime } : {}),
      accountLocked: u.locked,
    },
    [ENT_USER]: { department: u.department },
    meta: { resourceType: "User", created: "2025-01-15T09:00:00Z" },
  };
}

/**
 * SCIM list with a real filter and paging, as on Verify: totalResults is the
 * number of matches, startIndex is 1-based, count is the page size.
 * An invalid filter is a 400 (scimType invalidFilter, RFC 7644 §3.12).
 */
function scimQuery(s: SandboxState, q: URLSearchParams, all: Json[]): SandboxResponse {
  const raw = q.get("filter");
  let matched = all;
  if (raw) {
    const parsed = parseScimFilter(raw);
    if (!parsed.ok || !parsed.ast) {
      return ok(
        s,
        {
          schemas: ["urn:ietf:params:scim:api:messages:2.0:Error"],
          scimType: "invalidFilter",
          status: "400",
          detail: parsed.issues.find((i) => i.severity === "error")?.message ?? "Invalid filter.",
        },
        400
      );
    }
    matched = all.filter((r) => matchesScimFilter(r, parsed.ast!));
  }
  const { startIndex, count } = normalizeScimPage(q.get("startIndex"), q.get("count") ?? 100, 100, 2500);
  const page = matched.slice(startIndex - 1, startIndex - 1 + count);
  return ok(s, {
    schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
    totalResults: matched.length,
    startIndex,
    itemsPerPage: page.length,
    Resources: page,
  });
}

function factorToVerify(userId: string, f: MfaFactorRecord): Json {
  return {
    id: f.id,
    userId,
    type: f.rawType ?? f.type,
    nickname: f.label,
    attributes: f.target ? { nickname: f.target } : {},
    enabled: f.enabled,
    validated: f.validated,
    created: f.created,
    lastValidation: f.lastUsed,
    ...(f.attempts !== undefined ? { attempts: f.attempts } : {}),
  };
}

/** userId="abc" → abc */
function searchUserId(search: string | null): string | undefined {
  const m = search?.match(/userId\s*=\s*"([^"]+)"/);
  return m?.[1];
}

// ---------- Events ----------

function rawEvents(s: SandboxState, fromMs: number, toMs: number): Json[] {
  // Anchor short windows (HAR correlation) on their midpoint, long ones on "now".
  const anchor = toMs - fromMs <= 2 * 60 * 60 * 1000 ? Math.round((fromMs + toMs) / 2) : Math.min(toMs, Date.now());
  const events: Json[] = [];
  const push = (id: string, offsetMs: number, type: string, subtype: string, data: Json, geo: Json) =>
    events.push({ id, time: anchor + offsetMs, type, subtype, data, geoip: geo });

  // Narrative events for the HAR autopsy + posture telemetry, in Verify's raw shape.
  for (const e of buildDemoAuditEvents(anchor)) {
    const [city, country] = (e.location ?? "").split(",").map((x) => x.trim());
    events.push({
      id: e.id,
      time: e.timeMs,
      type: e.type,
      subtype: e.subtype,
      data: {
        ...e.rawData,
        result: e.result,
        username: e.username,
        applicationname: e.applicationName,
        applicationid: e.applicationId,
        clientid: e.clientId,
        correlationid: e.correlationId,
        cause: e.cause,
      },
      geoip: { ip: e.ip, city_name: city, country_iso_code: country },
    });
  }

  // Per-user activity so the Directory and MFA Rescue timelines have evidence.
  for (const u of s.directory.users) {
    if (u.locked) {
      push(`evt-sbx-${u.id}-lock`, -15 * 60_000, "authentication", "mfa_totp", {
        result: "failure", username: u.userName, applicationname: "Partner Portal SPA (React + Vite)",
        correlationid: `CORR-SBX-${u.id}-LOCK`, cause: "CSIAQ0153E Maximum failed TOTP attempts reached; account locked.",
      }, { ip: "198.51.100.24", city_name: "San Francisco", country_iso_code: "US" });
    } else if (u.active) {
      push(`evt-sbx-${u.id}-sso`, -28 * 60_000, "sso", "oidc_authorize", {
        result: "success", username: u.userName, applicationname: "Partner Portal SPA (React + Vite)",
        correlationid: `CORR-SBX-${u.id}-SSO`,
      }, { ip: "203.0.113.42", city_name: "Austin", country_iso_code: "US" });
    }
  }
  return events.filter((e) => (e.time as number) >= fromMs && (e.time as number) <= toMs);
}

// ---------- Router ----------

function recordWrite(s: SandboxState, method: string, path: string) {
  s.actions.push({ at: new Date().toISOString(), method, path });
}

export function handleSandboxRequest(
  methodIn: string | undefined,
  apiPath: string,
  body?: BodyInit | null
): SandboxResponse {
  const s = getSandboxState();
  const method = (methodIn ?? "GET").toUpperCase();
  const [rawPath, rawQuery = ""] = apiPath.split("?");
  const path = rawPath.replace(/\/+$/, "");
  const q = new URLSearchParams(rawQuery);
  const seg = path.split("/").filter(Boolean).map(decodeURIComponent);
  const json = (): Json => {
    if (typeof body !== "string" || !body) return {};
    try {
      return JSON.parse(body) as Json;
    } catch {
      return {};
    }
  };
  const isWrite = method !== "GET" && method !== "HEAD";
  if (!isWrite) {
    s.reads.push({ at: new Date().toISOString(), method, path: rawPath, ...(rawQuery ? { query: rawQuery } : {}) });
    // Large enough that a posture scan (which reads every module) can't evict a learner's reads.
    if (s.reads.length > 1000) s.reads.splice(0, s.reads.length - 1000);
  }
  const done = (r: SandboxResponse) => {
    if (isWrite && r.status < 400) recordWrite(s, method, rawPath);
    return r;
  };

  const appRes = handleApplications(s, method, seg, json());
  if (appRes) {
    const r =
      appRes.status >= 400
        ? err(s, appRes.status, String((appRes.data as Json).messageId), String((appRes.data as Json).messageDescription))
        : ok(s, appRes.data, appRes.status, appRes.headers);
    return isWrite ? done(r) : r;
  }

  if (seg[0] === "v1.0" && seg[1] === "apiclients") {
    const r = handleApiClients(s, method, seg, json());
    if (r) return done(r.status >= 400 ? err(s, r.status, String((r.data as Json).messageId), String((r.data as Json).messageDescription)) : ok(s, r.data, r.status));
  }

  const lcRes = handleLifecycle(s, method, seg, q, json());
  if (lcRes) {
    const r = lcRes.status >= 400 ? err(s, lcRes.status, String((lcRes.data as Json).messageId), String((lcRes.data as Json).messageDescription)) : ok(s, lcRes.data, lcRes.status);
    return isWrite && lcRes.status < 400 ? done(r) : r;
  }
  const privRes = handlePrivacy(s, method, seg, json());
  if (privRes) {
    const r = privRes.status >= 400 ? err(s, privRes.status, String((privRes.data as Json).messageId), String((privRes.data as Json).messageDescription)) : ok(s, privRes.data, privRes.status);
    return isWrite && privRes.status < 400 ? done(r) : r;
  }
  if (method === "GET" && path === "/config/v2.0/factors/fido2/relyingparties") return ok(s, fido2RelyingPartiesResponse());
  const idsRes = handleIdentitySources(s, method, seg, json());
  if (idsRes) {
    const r = idsRes.status >= 400 ? err(s, idsRes.status, String((idsRes.data as Json).messageId), String((idsRes.data as Json).messageDescription)) : ok(s, idsRes.data, idsRes.status);
    return isWrite && idsRes.status < 400 ? done(r) : r;
  }
  const polRes = handlePolicies(s, method, seg, json());
  if (polRes) {
    const r = polRes.status >= 400 ? err(s, polRes.status, String((polRes.data as Json).messageId), String((polRes.data as Json).messageDescription)) : ok(s, polRes.data, polRes.status);
    return isWrite && polRes.status < 400 ? done(r) : r;
  }

  if (path === "/v1.0/events" && method === "GET") {
    const to = Number(q.get("to") ?? Date.now());
    const from = Number(q.get("from") ?? to - 86_400_000);
    // IBM: values are a quoted, comma-separated list; the default is management, sso and authentication.
    const types = parseQuotedList(q.get("event_type"));
    const resources = parseQuotedList(q.get("resource"));
    s.eventsLab.queries.push({ types, resources });
    if (s.eventsLab.queries.length > 50) s.eventsLab.queries.shift();
    const now = Date.now();
    const typeOf = (e: Json) => String(e.event_type ?? e.type).toLowerCase();
    const lab = s.eventsLab.extra.map(({ offsetMs, ...e }): Json => ({ ...e, time: now + offsetMs })).filter((e) => (e.time as number) >= from && (e.time as number) <= to);
    const all = q.get("all_events") === "yes";
    // Lab events follow IBM's default set; the older narrative events (HAR correlation) are always
    // returned when no type is asked for, as before.
    const DEFAULT_TYPES = ["management", "sso", "authentication"];
    let list: Json[] = types.length
      ? [...rawEvents(s, from, to), ...lab].filter((e) => all || types.includes(typeOf(e)))
      : [...rawEvents(s, from, to), ...lab.filter((e) => all || DEFAULT_TYPES.includes(typeOf(e)))];
    if (resources.length) list = list.filter((e) => typeOf(e) !== "management" || resources.includes(String((e.data as Json)?.resource ?? "").toLowerCase()));
    const fk = q.get("filter_key");
    const fv = parseQuotedList(q.get("filter_value"));
    if (fk?.startsWith("data.") && fv.length && !fv.includes("*")) list = list.filter((e) => fv.includes(String((e.data as Json)?.[fk.slice(5)] ?? "").toLowerCase()));
    const asc = q.get("sort_order") === "asc";
    list.sort((a, b) => (asc ? 1 : -1) * ((a.time as number) - (b.time as number)));
    const size = Math.min(10000, Math.max(1, Number(q.get("size") ?? 50) || 50));
    const page = list.slice(0, size);
    const last = page[page.length - 1];
    return ok(s, { response: { events: { events: page, search_after: { total_events: list.length, max_size_limit: "false", time: last ? String(last.time) : undefined, id: last?.id } } } });
  }

  if (path === "/v1.0/attributes" && method === "GET") {
    return ok(s, [
      ...DEMO_DIRECTORY_ATTRIBUTES.map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
        datatype: a.dataType ?? "string",
        sourceType: "schema",
        schemaAttribute: { name: a.schemaAttributeName, scimName: a.scimName },
      })),
      ...s.attributes,
    ]);
  }

  // Attribute functions, attribute detail/update and the preview (see sandbox/attributes.ts).
  const attrRes = handleAttributeFunctions(s, method, seg, body);
  if (attrRes) return method === "PUT" ? done(ok(s, attrRes.data, attrRes.status)) : ok(s, attrRes.data, attrRes.status);


  // Branding themes (documented under /v1.0/branding/themes; see sandbox/themes.ts).
  const themeRes = handleThemes(s, method, seg, q, body);
  if (themeRes) {
    const r = ok(s, themeRes.data, themeRes.status, themeRes.headers);
    return isWrite && themeRes.status < 400 ? done(r) : r;
  }

  // Flow designer models (documented under /v1.0/config/models). PUT bodies are multipart text.
  const flowRes = handleFlows(s, method, seg, q, body);
  if (flowRes) {
    const r =
      flowRes.status >= 400
        ? ok(s, flowRes.data, flowRes.status)
        : ok(s, flowRes.data, flowRes.status, flowRes.headers);
    return isWrite ? done(r) : r;
  }

  // SCIM Users
  if (seg[0] === "v2.0" && seg[1] === "Users") {
    const users = s.directory.users;
    if (!seg[2] && method === "GET") {
      // memberOf (documented for large-group tenants) is searchable but not returned.
      const resources = users.map((u) => ({ ...userToScim(u), memberOf: u.groups.map((g) => g.id) }));
      const res = scimQuery(s, q, resources);
      if (res.status === 200) {
        const body = res.data as { Resources: Json[] };
        body.Resources = body.Resources.map((r) => {
          const { memberOf, ...rest } = r as Json & { memberOf?: unknown };
          void memberOf;
          return rest;
        });
      }
      return res;
    }
    const user = users.find((u) => u.id === seg[2]);
    if (!user) return err(s, 404, "SANDBOX_NOT_FOUND", `User '${seg[2]}' was not found.`);
    if (method === "GET") return ok(s, userToScim(user));
    if (method === "PATCH") {
      const ops = (json().Operations as Json[] | undefined) ?? [];
      for (const op of ops) {
        const p = String(op.path ?? "");
        if (op.op === "replace" && p === "active") user.active = truthy(op.value);
        if (op.op === "remove" && p.endsWith("pwdAccountLockedTime")) {
          user.pwdAccountLockedTime = undefined;
          user.locked = false;
        }
      }
      return done(ok(s, userToScim(user)));
    }
  }

  // SCIM Groups
  if (seg[0] === "v2.0" && seg[1] === "Groups" && method === "GET") {
    const toScim = (g: (typeof s.directory.groups)[number]) => ({
      id: g.id,
      displayName: g.displayName,
      [IBM_GROUP]: { description: g.description },
      members: g.members.map((m) => ({ value: m.id, displayName: m.displayName, type: m.type ?? "user" })),
    });
    if (!seg[2]) {
      // The docs say GET /v2.0/Groups doesn't return members; read a group by id for those.
      return scimQuery(s, q, s.directory.groups.map((g) => {
        const { members, ...rest } = toScim(g);
        void members;
        return rest;
      }));
    }
    const g = s.directory.groups.find((x) => x.id === seg[2]);
    return g ? ok(s, toScim(g)) : err(s, 404, "SANDBOX_NOT_FOUND", `Group '${seg[2]}' was not found.`);
  }

  // OIDC grants
  if (seg[0] === "v1.0" && seg[1] === "appgrants") {
    if (!seg[2] && method === "GET") {
      const uid = searchUserId(q.get("search"));
      const grants = uid
        ? s.directory.grantsByUser[uid] ?? []
        : Object.values(s.directory.grantsByUser).flat();
      return ok(s, { grants });
    }
    if (seg[2] && method === "DELETE") {
      let found = false;
      for (const k of Object.keys(s.directory.grantsByUser)) {
        const before = s.directory.grantsByUser[k].length;
        s.directory.grantsByUser[k] = s.directory.grantsByUser[k].filter((g) => g.id !== seg[2]);
        if (s.directory.grantsByUser[k].length !== before) found = true;
      }
      return found ? done(ok(s, {}, 204)) : err(s, 404, "SANDBOX_NOT_FOUND", `Grant '${seg[2]}' was not found.`);
    }
  }

  // Authenticator enrolments
  if (seg[0] === "v2.0" && seg[1] === "factors") {
    if (!seg[2] && method === "GET") {
      const uid = searchUserId(q.get("search"));
      const entries = Object.entries(s.directory.factorsByUser).filter(([k]) => !uid || k === uid);
      return ok(s, { factors: entries.flatMap(([k, list]) => list.map((f) => factorToVerify(k, f))) });
    }
  }

  // Authenticator deletes: only the documented path for the factor's own type works.
  if (method === "DELETE" && (seg[1] === "factors" || (seg[0] === "v1.0" && seg[1] === "authnmethods"))) {
    const id = decodeURIComponent(seg[seg.length - 1] ?? "");
    for (const k of Object.keys(s.directory.factorsByUser)) {
      const list = s.directory.factorsByUser[k];
      const idx = list.findIndex((f) => f.id === id);
      if (idx === -1) continue;
      if (factorDeletePath(list[idx].type, id) !== path) {
        return err(s, 404, "SANDBOX_WRONG_FACTOR_PATH", `'${id}' is a ${list[idx].type} enrolment; ${rawPath} is not its delete endpoint.`);
      }
      list.splice(idx, 1);
      return done(ok(s, {}, 204));
    }
    return err(s, 404, "SANDBOX_NOT_FOUND", `Authenticator '${id}' was not found.`);
  }

  return err(s, 404, "SANDBOX_NOT_MODELLED", `The practice tenant does not model ${method} ${rawPath}.`);
}
