/**
 * Practice-tenant model of the IBM Verify application APIs:
 *   GET/POST   /v1.0/applications
 *   GET/PUT/DELETE /v1.0/applications/{applicationId}
 *   GET/POST   /v1.0/owner/applications/{applicationId}/entitlements
 *
 * Request bodies are validated with the same Zod schemas the wizard uses
 * (src/lib/verify-api/schemas/application.ts, from IBM's documented OpenAPI),
 * so a body the practice tenant accepts is one IBM documents.
 */
import {
  applicationRequestSchema,
  entitlementUpdateSchema,
  validateApplicationRequest,
} from "@/lib/verify-api/schemas/application";
import {
  nextSandboxHex,
  nextSandboxUuid,
  type SandboxApp,
  type SandboxState,
} from "@/lib/server/sandbox/state";

type Json = Record<string, unknown>;

export interface AppResult {
  status: number;
  data: unknown;
  headers?: Record<string, string>;
}

const fail = (status: number, messageId: string, messageDescription: string): AppResult => ({
  status,
  data: { messageId, messageDescription },
});

const flag = (b: boolean | undefined) => (b ? "true" : "false");
const truthy = (v: unknown) => v === true || v === "true" || v === 1;

export function appToVerifyRecord(a: SandboxApp): Json {
  const grants = new Set(a.grantTypes ?? []);
  const providers: Json = { sso: { userOptions: a.protocol === "saml" ? "saml" : "oidc" } };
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
        accessTokenExpiry: a.accessTokenExpiry ?? 3600,
        ...(a.additionalConfig ? { additionalConfig: a.additionalConfig } : {}),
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
      assertionConsumerService: a.acsUrl ? [{ index: 0, url: a.acsUrl, default: true }] : [],
      properties: {
        providerId: a.providerId,
        assertionConsumerServiceUrl: a.acsUrl,
        ...(a.nameIdFormat ? { defaultNameIdFormat: a.nameIdFormat } : {}),
        ...(a.subjectNameIdSource ? { ici_reserved_subjectNameID: a.subjectNameIdSource } : {}),
        signAuthnResponse: flag(a.signResponse ?? false),
        // Read-only view used by the Posture Auditor; not part of the request schema.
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
    ...(a.provisioning ? { provisioning: structuredClone(a.provisioning) } : {}),
    _links: { self: { href: `/v1.0/applications/${a.id}` } },
  };
}

/** Copy the documented, learner-editable settings from a request body onto an app. */
function applyBody(s: SandboxState, app: SandboxApp, payload: Json, isCreate: boolean): AppResult | null {
  const providers = (payload.providers as Json | undefined) ?? {};
  const sso = (providers.sso as Json | undefined) ?? {};
  const oidc = providers.oidc as Json | undefined;
  const isOidc = String(sso.userOptions ?? (oidc ? "oidc" : "saml")).includes("oidc");
  if (!isCreate && (isOidc ? "oidc" : "saml") !== app.protocol) {
    return fail(400, "SANDBOX_INVALID_INPUT", "An application's protocol can't be changed. Create a new application instead.");
  }
  app.protocol = isOidc ? "oidc" : "saml";
  app.name = String(payload.name).trim();
  app.description = typeof payload.description === "string" ? payload.description : (app.description ?? "");
  app.templateId = String(payload.templateId ?? app.templateId ?? "1");
  if (payload.applicationState !== undefined) app.applicationState = truthy(payload.applicationState);
  // Account lifecycle: only apps that already provision keep a lifecycle; documented policy keys only.
  const prov = payload.provisioning as Json | undefined;
  const pol = prov?.policies as Json | undefined;
  if (!isCreate && app.provisioning && pol) {
    const cur = app.provisioning.policies;
    for (const k of ["provPolicy", "deProvPolicy", "deProvAction", "passwordSync"] as const) if (typeof pol[k] === "string") cur[k] = String(pol[k]);
    if (typeof pol.gracePeriod === "number") cur.gracePeriod = pol.gracePeriod;
    const ad = pol.adoptionPolicy as Json | undefined;
    if (ad && Array.isArray(ad.matchingAttributes)) {
      cur.adoptionPolicy.matchingAttributes = (ad.matchingAttributes as Json[])
        .filter((m) => typeof m.sourceId === "string" && typeof m.targetName === "string")
        .map((m) => ({ sourceId: String(m.sourceId), targetName: String(m.targetName) }));
    }
    const rp = (ad?.remediationPolicy as Json | undefined)?.policy;
    if (typeof rp === "string" && ["ON_CI", "NONE", "ON_TARGET"].includes(rp)) cur.adoptionPolicy.remediationPolicy = { policy: rp };
  }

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
      return fail(400, "SANDBOX_INVALID_INPUT", "At least one redirect URI is required for the authorization code grant.");
    }
    if (isCreate) app.clientId = nextSandboxUuid(s);
    app.redirectUris = redirectUris;
    app.grantTypes = grants.length ? grants : ["authorization_code"];
    app.requirePkce = truthy(oidc?.requirePkceVerification);
    app.isPublicClient = truthy(props.doNotGenerateClientSecret);
    app.accessTokenExpiry = typeof props.accessTokenExpiry === "number" ? props.accessTokenExpiry : 7200;
    // Documented additionalConfig fields are kept as sent (booleans and strings only).
    if (props.additionalConfig && typeof props.additionalConfig === "object") {
      const keep = Object.entries(props.additionalConfig as Json).filter(([, v]) => typeof v === "boolean" || typeof v === "string" || typeof v === "number");
      app.additionalConfig = { ...(app.additionalConfig ?? {}), ...Object.fromEntries(keep) };
    }
  } else {
    const saml = (providers.saml as Json | undefined) ?? {};
    const props = (saml.properties as Json | undefined) ?? {};
    app.providerId = String(props.providerId ?? "");
    app.acsUrl = String(props.assertionConsumerServiceUrl ?? "");
    app.nameIdFormat = typeof props.defaultNameIdFormat === "string" ? props.defaultNameIdFormat : undefined;
    app.subjectNameIdSource =
      typeof props.ici_reserved_subjectNameID === "string" ? props.ici_reserved_subjectNameID : undefined;
    app.signResponse = truthy(props.signAuthnResponse);
    if (app.signAssertion === undefined) app.signAssertion = true;
  }
  return null;
}

function schemaError(payload: Json): AppResult | null {
  const v = validateApplicationRequest(payload);
  if (v.ok) return null;
  const first = v.issues[0];
  return fail(400, "SANDBOX_INVALID_INPUT", `Invalid application body: ${first.path || "(body)"} — ${first.message}`);
}

function createApp(s: SandboxState, payload: Json): AppResult {
  const bad = schemaError(payload);
  if (bad) return bad;
  const name = String(payload.name).trim();
  if (s.apps.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
    return fail(409, "SANDBOX_CONFLICT", `An application named '${name}' already exists.`);
  }
  const id = `app-sbx-${nextSandboxHex(s)}`;
  const app: SandboxApp = {
    id,
    name,
    protocol: "oidc",
    createdAt: new Date().toISOString(),
    createdByLearner: true,
    // A new app has no entitlements until someone grants them (docs: updateentitlements).
    entitlementType: "assigned_only",
    birthRightAccess: false,
    entitledGroupIds: [],
    entitledUserIds: [],
    signAssertion: true,
    signResponse: false,
  };
  const e = applyBody(s, app, payload, true);
  if (e) return e;
  s.apps.unshift(app);
  const record = appToVerifyRecord(app);
  if (app.protocol === "oidc" && !app.isPublicClient) {
    ((record.providers as Json).oidc as { properties: Json }).properties.clientSecret = `sbx_${nextSandboxHex(s, 18)}`;
  }
  return { status: 201, data: record, headers: { location: `/v1.0/applications/${id}` } };
}

function updateApp(s: SandboxState, app: SandboxApp, payload: Json): AppResult {
  const bad = schemaError(payload);
  if (bad) return bad;
  const name = String(payload.name).trim();
  if (s.apps.some((a) => a.id !== app.id && a.name.toLowerCase() === name.toLowerCase())) {
    return fail(409, "SANDBOX_CONFLICT", `Another application is already named '${name}'.`);
  }
  const draft = structuredClone(app);
  const e = applyBody(s, draft, payload, false);
  if (e) return e;
  Object.assign(app, draft, { updatedByLearner: true });
  return { status: 200, data: appToVerifyRecord(app) };
}

function entitlementsView(s: SandboxState, app: SandboxApp): Json {
  const groups = (app.entitledGroupIds ?? []).map((id) => {
    const g = s.directory.groups.find((x) => x.id === id);
    return { id: `ent-${app.id}-${id}`, assignee: { subjectId: id, subjectType: "group", displayName: g?.displayName ?? id }, grantType: "DISC" };
  });
  const users = (app.entitledUserIds ?? []).map((id) => {
    const u = s.directory.users.find((x) => x.id === id);
    return { id: `ent-${app.id}-${id}`, assignee: { subjectId: id, subjectType: "user", displayName: u?.displayName ?? id }, grantType: "DISC" };
  });
  return { birthRightAccess: Boolean(app.birthRightAccess), requestAccess: false, entitlements: [...groups, ...users] };
}

function updateEntitlements(s: SandboxState, app: SandboxApp, payload: Json): AppResult {
  const parsed = entitlementUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return fail(400, "SANDBOX_INVALID_INPUT", `Invalid entitlement body: ${i.path.join(".") || "(body)"} — ${i.message}`);
  }
  const body = parsed.data;
  const groups = new Set(app.entitledGroupIds ?? []);
  const users = new Set(app.entitledUserIds ?? []);
  for (const add of body.additions ?? []) {
    const { subjectId, subjectType } = add.assignee;
    if (subjectType === "group") {
      if (!s.directory.groups.some((g) => g.id === subjectId)) return fail(404, "SANDBOX_NOT_FOUND", `Group '${subjectId}' was not found.`);
      groups.add(subjectId);
    } else if (subjectType === "user") {
      if (!s.directory.users.some((u) => u.id === subjectId)) return fail(404, "SANDBOX_NOT_FOUND", `User '${subjectId}' was not found.`);
      users.add(subjectId);
    }
  }
  for (const del of body.deletions ?? []) {
    const subject = del.replace(`ent-${app.id}-`, "");
    groups.delete(subject);
    users.delete(subject);
  }
  if (body.birthRightAccess !== undefined) app.birthRightAccess = body.birthRightAccess;
  app.entitledGroupIds = [...groups];
  app.entitledUserIds = [...users];
  app.entitlementType = app.birthRightAccess ? "default_entitlement_all" : "assigned_only";
  return { status: 200, data: entitlementsView(s, app) };
}

/** True when the user can sign in to the app (birthright, direct, or via a group). */
export function userIsEntitled(s: SandboxState, app: SandboxApp, userId: string): boolean {
  if (app.birthRightAccess ?? app.entitlementType === "default_entitlement_all") return true;
  if ((app.entitledUserIds ?? []).includes(userId)) return true;
  const user = s.directory.users.find((u) => u.id === userId);
  return Boolean(user?.groups.some((g) => (app.entitledGroupIds ?? []).includes(g.id)));
}

/** Route /v1.0/applications/... and /v1.0/owner/applications/.../entitlements. Returns null if not handled. */
export function handleApplications(s: SandboxState, method: string, seg: string[], body: Json): AppResult | null {
  const owner = seg[0] === "v1.0" && seg[1] === "owner" && seg[2] === "applications";
  if (owner) {
    const app = s.apps.find((a) => a.id === seg[3]);
    if (seg[4] !== "entitlements") return null;
    if (!app) return fail(404, "SANDBOX_NOT_FOUND", `Application '${seg[3]}' was not found.`);
    if (method === "GET") return { status: 200, data: entitlementsView(s, app) };
    if (method === "POST") return updateEntitlements(s, app, body);
    return null;
  }
  if (!(seg[0] === "v1.0" && seg[1] === "applications")) return null;
  const id = seg[2];
  if (!id) {
    if (method === "GET") return { status: 200, data: { _embedded: { applications: s.apps.map(appToVerifyRecord) }, totalCount: s.apps.length } };
    if (method === "POST") return createApp(s, body);
    return null;
  }
  const idx = s.apps.findIndex((a) => a.id === id);
  if (idx === -1) return fail(404, "SANDBOX_NOT_FOUND", `Application '${id}' was not found.`);
  if (seg[3]) return null;
  if (method === "GET") return { status: 200, data: appToVerifyRecord(s.apps[idx]) };
  if (method === "PUT") return updateApp(s, s.apps[idx], body);
  if (method === "DELETE") {
    s.apps.splice(idx, 1);
    return { status: 204, data: {} };
  }
  return null;
}

export { applicationRequestSchema };
