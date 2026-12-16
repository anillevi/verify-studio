/**
 * In-process fake of the IBM Verify REST API, backed by the practice-tenant
 * state. It returns the same JSON shapes the real tenant returns, so route
 * handlers run their normal (live) mapping code for the practice tenant too.
 *
 * Only the endpoints Verify Studio calls are modelled. Anything else returns
 * 404 like an unknown path on a real tenant. Error messageIds are prefixed
 * SANDBOX_ so they are never mistaken for real IBM Verify error codes.
 */
import { buildDemoAuditEvents, DEMO_DIRECTORY_ATTRIBUTES } from "@/lib/server/demo-crypto";
import type { DirectoryUserSummary, MfaFactorRecord } from "@/lib/server/verify-scim";
import {
  getSandboxState,
  nextSandboxHex,
  nextSandboxUuid,
  type SandboxApp,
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

// ---------- Applications ----------

const flag = (b: boolean | undefined) => (b ? "true" : "false");

export function appToVerifyRecord(a: SandboxApp): Json {
  const grants = new Set(a.grantTypes ?? []);
  const providers: Json = {
    sso: { userOptions: a.protocol === "saml" ? "saml" : "oidc" },
  };
  if (a.protocol === "oidc") {
    providers.oidc = {
      requirePkceVerification: flag(a.requirePkce),
      token: {
        accessTokenExpiry: a.accessTokenExpiry ?? 3600,
        ...(a.refreshTokenExpiry ? { refreshTokenExpiry: a.refreshTokenExpiry } : {}),
      },
      properties: {
        clientId: a.clientId,
        redirectUris: a.redirectUris ?? [],
        doNotGenerateClientSecret: flag(a.isPublicClient),
        generateRefreshToken: flag(grants.has("refresh_token")),
        grantTypes: {
          authorizationCode: flag(grants.has("authorization_code")),
          clientCredentials: flag(grants.has("client_credentials")),
          ropc: flag(grants.has("password")),
          deviceFlow: flag(grants.has("device_code")),
          implicit: flag(grants.has("implicit")),
          jwtBearer: flag(grants.has("jwt_bearer")),
        },
      },
    };
  } else if (a.protocol === "saml") {
    providers.saml = {
      properties: {
        providerId: a.providerId,
        assertionConsumerServiceUrl: a.acsUrl,
        signAssertion: flag(a.signAssertion ?? true),
        signResponse: flag(a.signResponse ?? false),
      },
    };
  }
  return {
    _id: a.id,
    name: a.name,
    companyName: a.companyName,
    description: a.description,
    templateId: a.templateId,
    applicationState: a.applicationState ?? true,
    created: a.createdAt,
    entitlement: a.entitlementType ? { accessType: a.entitlementType } : undefined,
    providers,
    _links: { self: { href: `/v1.0/applications/${a.id}` } },
  };
}

function truthy(v: unknown): boolean {
  return v === true || v === "true" || v === 1;
}

function createApp(s: SandboxState, payload: Json): SandboxResponse {
  const providers = (payload.providers as Json | undefined) ?? {};
  const sso = (providers.sso as Json | undefined) ?? {};
  const oidc = providers.oidc as Json | undefined;
  const isOidc = String(sso.userOptions ?? (oidc ? "oidc" : "saml")).includes("oidc");
  const name = String(payload.name ?? "").trim();
  if (!name) return err(s, 400, "SANDBOX_INVALID_INPUT", "The application name is required.");
  if (s.apps.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
    return err(s, 409, "SANDBOX_CONFLICT", `An application named '${name}' already exists.`);
  }

  const id = `app-sbx-${nextSandboxHex(s)}`;
  const entitlement = (payload.entitlement as Json | undefined) ?? {};
  const app: SandboxApp = {
    id,
    name,
    companyName: typeof payload.companyName === "string" ? payload.companyName : undefined,
    description: typeof payload.description === "string" ? payload.description : "",
    templateId: String(payload.templateId ?? "1"),
    protocol: isOidc ? "oidc" : "saml",
    applicationState: payload.applicationState === undefined ? true : truthy(payload.applicationState),
    entitlementType:
      typeof entitlement.accessType === "string" ? entitlement.accessType : "default_entitlement_all",
    createdAt: new Date().toISOString(),
    createdByLearner: true,
    signAssertion: true,
    signResponse: false,
  };
  let clientSecret: string | undefined;

  if (isOidc) {
    const props = (oidc?.properties as Json | undefined) ?? {};
    const gt = (props.grantTypes as Json | undefined) ?? {};
    const grants: string[] = [];
    if (truthy(gt.authorizationCode)) grants.push("authorization_code");
    if (truthy(gt.clientCredentials)) grants.push("client_credentials");
    if (truthy(gt.ropc)) grants.push("password");
    if (truthy(gt.deviceFlow)) grants.push("device_code");
    if (truthy(gt.implicit)) grants.push("implicit");
    if (truthy(gt.jwtBearer)) grants.push("jwt_bearer");
    if (truthy(props.generateRefreshToken)) grants.push("refresh_token");
    const redirectUris = Array.isArray(props.redirectUris) ? props.redirectUris.map(String) : [];
    if (grants.includes("authorization_code") && redirectUris.length === 0) {
      return err(s, 400, "SANDBOX_INVALID_INPUT", "At least one redirect URI is required for the authorization code grant.");
    }
    app.clientId = nextSandboxUuid(s);
    app.redirectUris = redirectUris;
    app.grantTypes = grants.length ? grants : ["authorization_code"];
    app.requirePkce = truthy(oidc?.requirePkceVerification) || truthy(props.requirePkceVerification);
    app.isPublicClient = truthy(props.doNotGenerateClientSecret);
    app.accessTokenExpiry = 7200;
    if (!app.isPublicClient) clientSecret = `sbx_${nextSandboxHex(s, 18)}`;
  } else {
    const saml = (providers.saml as Json | undefined) ?? {};
    const props = (saml.properties as Json | undefined) ?? {};
    app.providerId = String(props.providerId ?? props.serviceProviderId ?? "");
    app.acsUrl = String(props.assertionConsumerServiceUrl ?? "");
    if (!app.providerId || !app.acsUrl) {
      return err(s, 400, "SANDBOX_INVALID_INPUT", "SAML applications need a provider ID and an assertion consumer service URL.");
    }
  }

  s.apps.unshift(app);
  const record = appToVerifyRecord(app);
  if (clientSecret) {
    ((record.providers as Json).oidc as { properties: Json }).properties.clientSecret = clientSecret;
  }
  return ok(s, record, 201, { location: `/v1.0/applications/${id}` });
}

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

function scimFilterTerm(filter: string | null): string {
  if (!filter) return "";
  const m = filter.match(/"((?:[^"\\]|\\.)*)"/);
  return m ? m[1].replace(/\\(.)/g, "$1").toLowerCase() : "";
}

function scimList(resources: Json[]): Json {
  return {
    schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
    totalResults: resources.length,
    Resources: resources,
  };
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
    s.reads.push({ at: new Date().toISOString(), method, path: rawPath });
    if (s.reads.length > 200) s.reads.splice(0, s.reads.length - 200);
  }
  const done = (r: SandboxResponse) => {
    if (isWrite && r.status < 400) recordWrite(s, method, rawPath);
    return r;
  };

  // /v1.0/applications[/{id}[/entitlements]]
  if (seg[0] === "v1.0" && seg[1] === "applications") {
    const id = seg[2];
    if (!id) {
      if (method === "GET") return ok(s, { _embedded: { applications: s.apps.map(appToVerifyRecord) }, totalCount: s.apps.length });
      if (method === "POST") return done(createApp(s, json()));
    } else {
      const idx = s.apps.findIndex((a) => a.id === id);
      if (idx === -1) return err(s, 404, "SANDBOX_NOT_FOUND", `Application '${id}' was not found.`);
      if (seg[3] === "entitlements" && method === "POST") return done(ok(s, {}, 204));
      if (!seg[3] && method === "GET") return ok(s, appToVerifyRecord(s.apps[idx]));
      if (!seg[3] && method === "DELETE") {
        s.apps.splice(idx, 1);
        return done(ok(s, {}, 204));
      }
    }
  }

  if (path === "/v1.0/apiclients" && method === "GET") {
    return ok(s, {
      apiClients: s.apiClients.map((c) => ({
        id: c.id,
        clientId: c.id,
        clientName: c.clientName,
        description: c.description,
        enabled: c.enabled,
        entitlements: c.entitlements,
        ipFilterOp: { ipFilters: c.ipFilters },
        created: c.created,
      })),
    });
  }

  if (path === "/v5.0/policyvault/accesspolicy" && method === "GET") {
    return ok(s, { policies: s.policies, total: s.policies.length });
  }

  if (path === "/v1.0/events" && method === "GET") {
    const to = Number(q.get("to") ?? Date.now());
    const from = Number(q.get("from") ?? to - 86_400_000);
    const types = (q.get("event_type") ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    let list = rawEvents(s, from, to);
    if (types.length) list = list.filter((e) => types.includes(String(e.type).toLowerCase()));
    list.sort((a, b) => (b.time as number) - (a.time as number));
    return ok(s, { response: { events: { events: list, search_after: { total_events: list.length } } } });
  }

  if (path === "/v1.0/attributes" && method === "GET") {
    return ok(
      s,
      DEMO_DIRECTORY_ATTRIBUTES.map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
        datatype: a.dataType ?? "string",
        schemaAttribute: { name: a.schemaAttributeName, scimName: a.scimName },
      }))
    );
  }

  if (path === "/v1.0/attributefunctions" && method === "GET") {
    return ok(s, [{ name: "toLowerCase" }, { name: "concat" }, { name: "base64Encode" }]);
  }

  if (path === "/v1.0/branding/themes" && method === "GET") {
    return ok(s, { themeRegistrations: s.themes });
  }
  if (seg[0] === "v1.0" && seg[1] === "branding" && seg[2] === "themes" && seg[3] && method === "PUT") {
    const theme = s.themes.find((t) => t.id === seg[3]);
    if (!theme) return err(s, 404, "SANDBOX_NOT_FOUND", `Theme '${seg[3]}' was not found.`);
    theme.customCssBytes = typeof body === "string" ? body.length : 0;
    theme.lastModified = new Date().toISOString();
    return done(ok(s, {}, 204));
  }

  if (path === "/v1.0/flows" && method === "GET") {
    return ok(s, { flows: [] });
  }

  // SCIM Users
  if (seg[0] === "v2.0" && seg[1] === "Users") {
    const users = s.directory.users;
    if (!seg[2] && method === "GET") {
      const term = scimFilterTerm(q.get("filter"));
      const count = Number(q.get("count") ?? 100);
      const matched = term
        ? users.filter((u) =>
            [u.userName, u.displayName, u.email, u.givenName, u.familyName, u.department]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(term))
          )
        : users;
      return ok(s, scimList(matched.slice(0, count).map(userToScim)));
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
      const term = scimFilterTerm(q.get("filter"));
      const list = term
        ? s.directory.groups.filter(
            (g) => g.displayName.toLowerCase().includes(term) || (g.description ?? "").toLowerCase().includes(term)
          )
        : s.directory.groups;
      return ok(s, scimList(list.map(toScim)));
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
    if (seg[2] && seg[3] && method === "DELETE") {
      for (const k of Object.keys(s.directory.factorsByUser)) {
        const list = s.directory.factorsByUser[k];
        const idx = list.findIndex((f) => f.id === seg[3]);
        if (idx !== -1) {
          list.splice(idx, 1);
          return done(ok(s, {}, 204));
        }
      }
      return err(s, 404, "SANDBOX_NOT_FOUND", `Authenticator '${seg[3]}' was not found.`);
    }
  }

  return err(s, 404, "SANDBOX_NOT_MODELLED", `The practice tenant does not model ${method} ${rawPath}.`);
}
