/**
 * Practice-tenant privacy API (Phase 7.4). Paths and bodies follow IBM's reference:
 * GET /config/v1.0/privacy/{purposes,access-types,rules,consents}, GET/PUT
 * /config/v1.0/privacy/policies/default ({ruleList}, 204) and PUT /config/v1.0/privacy/rules/{id}
 * (required: name, legalCategory, decision.result, conditions; 204).
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { RULE_DECISIONS } from "@/lib/privacy/model";

type Json = Record<string, unknown>;
interface Res {
  status: number;
  data: unknown;
}
const fail = (status: number, messageId: string, messageDescription: string): Res => ({ status, data: { messageId, messageDescription } });
const page = (key: string, items: unknown[]) => ({ limit: 50, page: 1, total: items.length, count: items.length, [key]: items });

export function handlePrivacy(s: SandboxState, method: string, seg: string[], body: unknown): Res | null {
  if (seg[0] !== "config" || seg[1] !== "v1.0" || seg[2] !== "privacy") return null;
  const p = s.privacy;
  const kind = seg[3];
  const id = seg[4];
  if (method === "GET" && !id) {
    if (kind === "purposes") return { status: 200, data: page("purposes", p.purposes) };
    if (kind === "access-types") return { status: 200, data: page("access-types", p.accessTypes) };
    // IBM's schema says `results`; the live tenant answers `rules`. The practice tenant matches live.
    if (kind === "rules") return { status: 200, data: page("rules", p.rules) };
    if (kind === "consents") return { status: 200, data: page("consents", p.consents) };
  }
  if (kind === "policies") {
    if (id !== "default") return fail(404, "CSIBN0404E", "The policy was not found.");
    if (method === "GET") return { status: 200, data: { ...p.policy, meta: { policySizeLimit: 50 } } };
    if (method === "PUT") {
      const list = (body as Json | null)?.ruleList;
      if (!Array.isArray(list) || list.some((x) => typeof x !== "string")) return fail(400, "SANDBOX_BAD_POLICY", "ruleList (an array of rule ids) is required.");
      const known = new Set(p.rules.map((r) => String(r.id)));
      const unknown = (list as string[]).filter((x) => !known.has(x));
      if (unknown.length) return fail(400, "SANDBOX_BAD_POLICY", `Unknown rule ${unknown[0]}.`);
      if (new Set(list).size !== list.length) return fail(400, "SANDBOX_BAD_POLICY", "A rule can be in the policy once.");
      if (list.length > 50) return fail(400, "SANDBOX_BAD_POLICY", "The policy allows at most 50 rules.");
      p.policy = { ...p.policy, version: p.policy.version + 1, ruleList: [...(list as string[])] };
      return { status: 204, data: null };
    }
  }
  if (kind === "rules" && id) {
    const r = p.rules.find((x) => x.id === id);
    if (!r) return fail(404, "CSIBN0404E", "The privacy rule was not found.");
    if (method === "GET") return { status: 200, data: r };
    if (method === "PUT") {
      const b = (body ?? {}) as Json;
      const d = (b.decision ?? {}) as Json;
      if (typeof b.name !== "string" || !b.name.trim()) return fail(400, "SANDBOX_BAD_RULE", "name is required.");
      if (![1, 2, 3, 4].includes(b.legalCategory as number)) return fail(400, "SANDBOX_BAD_RULE", "legalCategory must be 1, 2, 3 or 4.");
      if (!(RULE_DECISIONS as unknown[]).includes(d.result)) return fail(400, "SANDBOX_BAD_RULE", "decision.result must be ALLOW, DENY, ASSENT_IMPLICIT or ASSENT_EXPLICIT.");
      if (!Array.isArray(b.conditions)) return fail(400, "SANDBOX_BAD_RULE", "conditions is required.");
      const keep: Json = { id: r.id };
      for (const k of ["name", "description", "startTime", "endTime", "discloseable", "assentUIDefault", "legalCategory", "tags", "decision", "conditions"]) if (b[k] !== undefined) keep[k] = b[k];
      p.rules = p.rules.map((x) => (x.id === id ? keep : x));
      return { status: 204, data: null };
    }
  }
  return fail(405, "SANDBOX_METHOD_NOT_ALLOWED", `${method} isn't supported for this privacy path in the practice tenant.`);
}
