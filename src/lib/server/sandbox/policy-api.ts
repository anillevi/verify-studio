/**
 * Practice-tenant /v5.0/policyvault/accesspolicy: list, get one, update. Documented:
 * listaccesspolicies (readAccessPolicies or manageAccessPolicies), getaccesspolicy,
 * updateaccesspolicy ("Update the primary revision ... if the change is significant a new
 * revision will be created"). Only the sandbox accepts writes; live tenants are read here.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { policyJson } from "@/lib/server/sandbox/policies";

type Json = Record<string, unknown>;
interface Res {
  status: number;
  data: unknown;
}
const fail = (status: number, messageId: string, messageDescription: string): Res => ({ status, data: { messageId, messageDescription } });

export function handlePolicies(s: SandboxState, method: string, seg: string[], body: unknown): Res | null {
  if (seg[0] !== "v5.0" || seg[1] !== "policyvault" || seg[2] !== "accesspolicy") return null;
  const id = seg[3] ? decodeURIComponent(seg[3]) : undefined;
  if (!id && method === "GET") {
    const policies = s.policies.map(policyJson);
    return { status: 200, data: { total: policies.length, count: policies.length, limit: 1000, page: 1, policies } };
  }
  const p = s.policies.find((x) => x.id === id);
  if (!p) return fail(404, "CSIAH0619E", "The access policy was not found.");
  if (method === "GET") return { status: 200, data: policyJson(p) };
  if (method === "PUT") {
    if (p.predefined) return fail(400, "SANDBOX_POLICY_PREDEFINED", "Predefined policies can't be modified. Copy it into a new policy instead.");
    const b = (body ?? {}) as Json;
    if (!Array.isArray(b.rules)) return fail(400, "SANDBOX_POLICY_BAD_REQUEST", "Send the policy with its rules.");
    p.rules = b.rules as Json[];
    if (typeof b.description === "string") p.description = b.description;
    p.revision = (p.revision ?? 1) + 1;
    return { status: 200, data: policyJson(p) };
  }
  return fail(405, "SANDBOX_METHOD_NOT_ALLOWED", `${method} isn't supported for access policies in the practice tenant.`);
}
