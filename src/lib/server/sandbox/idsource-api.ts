/**
 * Practice-tenant identity source API: GET /v2.0/identitysources, GET /v1.0/identitysourcetypes,
 * GET /v1.0/config/firstfactorpolicy and PUT /v2.0/identitysources/{id} (IBM: manageIdentitySources,
 * 204). The PUT only changes enabled and the known non-secret properties; secrets stay.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { SOURCE_TYPES } from "@/lib/server/sandbox/idsources";

type Json = Record<string, unknown>;
interface Res {
  status: number;
  data: unknown;
}
const EDITABLE = new Set(["show_end_user", "show_admin_user", "show_end_user_fido", "show_end_user_qr", "jitEnabled", "identityLinkingEnabled"]);
const fail = (status: number, messageId: string, messageDescription: string): Res => ({ status, data: { messageId, messageDescription } });

export function handleIdentitySources(s: SandboxState, method: string, seg: string[], body: unknown): Res | null {
  const path = seg.join("/");
  if (method === "GET" && path === "v1.0/identitysourcetypes") return { status: 200, data: { totalCount: SOURCE_TYPES.length, identitySourceTypes: SOURCE_TYPES } };
  if (method === "GET" && path === "v1.0/config/firstfactorpolicy") return { status: 200, data: { policies: [] } };
  if (seg[0] !== "v2.0" || seg[1] !== "identitysources") return null;
  if (!seg[2] && method === "GET") return { status: 200, data: { total: s.identitySources.length, identitySources: s.identitySources } };
  const src = s.identitySources.find((x) => x.id === decodeURIComponent(seg[2] ?? ""));
  if (!src) return fail(404, "CSIBN0404E", "The identity source was not found.");
  if (method === "GET") return { status: 200, data: src };
  if (method !== "PUT") return fail(405, "SANDBOX_METHOD_NOT_ALLOWED", `${method} isn't supported for identity sources in the practice tenant.`);
  const b = (body ?? {}) as Json;
  if (typeof b.enabled === "boolean") {
    if (!b.enabled && s.identitySources.filter((x) => x.enabled && x.id !== src.id).length === 0) {
      return fail(400, "SANDBOX_LAST_SOURCE", "There must be at least one identity provider that is enabled to sign in to Verify.");
    }
    src.enabled = b.enabled;
  }
  for (const p of (Array.isArray(b.properties) ? b.properties : []) as Json[]) {
    const key = String(p.key);
    if (!EDITABLE.has(key)) continue;
    const value = String(p.value) === "true" ? "true" : "false";
    const cur = src.properties.find((x) => x.key === key);
    if (cur) cur.value = value;
    else src.properties.push({ key, value, sensitive: false });
  }
  return { status: 204, data: null };
}
