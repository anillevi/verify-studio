/**
 * Practice-tenant model of /v1.0/apiclients, following the request schema on
 * https://docs.verify.ibm.com/verify/reference/createapiclient (checked
 * 2026-12-15): required clientName, enabled, entitlements; clientSecret is
 * generated when omitted and returned once; ipFilterOp is "allow" | "deny" | null.
 */
import { ENTITLEMENTS } from "@/lib/verify-api/entitlements";
import {
  nextSandboxHex,
  nextSandboxUuid,
  type SandboxApiClient,
  type SandboxState,
} from "@/lib/server/sandbox/state";

type Json = Record<string, unknown>;

export interface ApiClientResult {
  status: number;
  data: unknown;
}

const invalid = (messageDescription: string): ApiClientResult => ({
  status: 400,
  data: { messageId: "SANDBOX_INVALID_INPUT", messageDescription },
});

export function apiClientToVerifyRecord(c: SandboxApiClient): Json {
  return {
    id: c.id,
    clientId: c.id,
    clientName: c.clientName,
    description: c.description,
    enabled: c.enabled,
    entitlements: c.entitlements,
    ipFilterOp: c.ipFilters.length ? (c.ipFilterOp ?? "allow") : null,
    ipFilters: c.ipFilters,
    created: c.created,
  };
}

function validate(payload: Json): { client?: Omit<SandboxApiClient, "id" | "created">; error?: ApiClientResult } {
  const clientName = typeof payload.clientName === "string" ? payload.clientName.trim() : "";
  if (!clientName) return { error: invalid("clientName is required.") };
  if (typeof payload.enabled !== "boolean") return { error: invalid("enabled is required and must be a boolean.") };
  if (!Array.isArray(payload.entitlements) || payload.entitlements.some((e) => typeof e !== "string")) {
    return { error: invalid("entitlements is required and must be an array of strings.") };
  }
  const entitlements = [...new Set(payload.entitlements as string[])];
  // Reject ids that can't be entitlements (typos like "read users"). Ids not in
  // Verify Studio's catalogue but shaped like one are accepted, since the
  // catalogue only lists what has been checked against the docs.
  const malformed = entitlements.filter((e) => !ENTITLEMENTS[e] && !/^(read|manage|update|delete|create)[A-Z][A-Za-z]+$/.test(e));
  if (malformed.length) {
    return { error: invalid(`Unknown entitlement(s): ${malformed.join(", ")}.`) };
  }
  const op = payload.ipFilterOp ?? null;
  if (op !== null && op !== "allow" && op !== "deny") return { error: invalid("ipFilterOp must be 'allow', 'deny' or null.") };
  const ipFilters = Array.isArray(payload.ipFilters) ? (payload.ipFilters as unknown[]).map(String) : [];
  const badIp = ipFilters.find((ip) => !/^[0-9a-fA-F:.]+(\/\d{1,3})?$/.test(ip));
  if (badIp) return { error: invalid(`'${badIp}' is not an IP address or CIDR range.`) };
  return {
    client: {
      clientName,
      description: typeof payload.description === "string" ? payload.description : undefined,
      enabled: payload.enabled,
      entitlements,
      ipFilters: op === null ? [] : ipFilters,
      ipFilterOp: op === null ? undefined : op,
      createdByLearner: true,
    },
  };
}

export function handleApiClients(s: SandboxState, method: string, seg: string[], payload: Json): ApiClientResult | undefined {
  const id = seg[2];
  if (!id) {
    if (method === "GET") return { status: 200, data: { apiClients: s.apiClients.map(apiClientToVerifyRecord) } };
    if (method === "POST") {
      const { client, error } = validate(payload);
      if (error) return error;
      if (s.apiClients.some((c) => c.clientName.toLowerCase() === client!.clientName.toLowerCase())) {
        return { status: 409, data: { messageId: "SANDBOX_CONFLICT", messageDescription: `An API client named '${client!.clientName}' already exists.` } };
      }
      const created: SandboxApiClient = { ...client!, id: nextSandboxUuid(s), created: new Date().toISOString() };
      s.apiClients.push(created);
      // The secret is shown once and never stored, as on a real tenant.
      const secret = typeof payload.clientSecret === "string" && payload.clientSecret ? payload.clientSecret : nextSandboxHex(s, 16);
      return { status: 201, data: { ...apiClientToVerifyRecord(created), clientSecret: secret } };
    }
    return undefined;
  }
  const idx = s.apiClients.findIndex((c) => c.id === id);
  // IBM deleteapiclient: "A successful response is returned even if the object does not exist."
  if (idx === -1 && method === "DELETE") return { status: 204, data: {} };
  if (idx === -1) return { status: 404, data: { messageId: "SANDBOX_NOT_FOUND", messageDescription: `API client '${id}' was not found.` } };
  if (method === "GET") return { status: 200, data: apiClientToVerifyRecord(s.apiClients[idx]) };
  if (method === "PUT") {
    const { client, error } = validate(payload);
    if (error) return error;
    const prev = s.apiClients[idx];
    s.apiClients[idx] = { ...client!, id: prev.id, created: prev.created, createdByLearner: prev.createdByLearner };
    return { status: 204, data: {} };
  }
  if (method === "DELETE") {
    s.apiClients.splice(idx, 1);
    return { status: 204, data: {} };
  }
  return undefined;
}
