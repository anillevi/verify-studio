/**
 * Turns the API's policy JSON into AccessPolicy. Accepts the GET shape (conditions as an
 * array of { type, attributes }) and the documented POST shape (conditions as an object
 * keyed by type, result.extendedAction.action).
 */
import type { AccessPolicy, PolicyAttribute, PolicyCondition, PolicyRule } from "@/lib/policy/types";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : v === undefined || v === null ? [] : [String(v)]);

function attrs(v: unknown): PolicyAttribute[] {
  return (Array.isArray(v) ? v : []).map((a) => {
    const o = obj(a);
    return { name: String(o.name ?? ""), opCode: String(o.opCode ?? "EQ"), values: strs(o.values) };
  });
}

function condition(type: string, raw: Json): PolicyCondition {
  const c: PolicyCondition = { type, attributes: attrs(raw.attributes) };
  if (raw.opCode !== undefined) c.opCode = String(raw.opCode);
  if (raw.values !== undefined) c.values = strs(raw.values);
  if (raw.enabled !== undefined) c.enabled = raw.enabled === true || raw.enabled === "true";
  return c;
}

function conditions(v: unknown): PolicyCondition[] {
  if (Array.isArray(v)) return v.map((c) => condition(String(obj(c).type ?? "unknown"), obj(c)));
  return Object.entries(obj(v)).map(([type, c]) => condition(type, obj(c)));
}

export function normalizeRule(raw: unknown, index: number): PolicyRule {
  const r = obj(raw);
  const result = obj(r.result);
  const action = String(result.action ?? obj(result.extendedAction).action ?? "ACTION_DENY");
  return {
    id: String(r.id ?? index + 1),
    name: String(r.name ?? `rule ${index + 1}`),
    description: r.description ? String(r.description) : undefined,
    alwaysRun: r.alwaysRun === true,
    firstFactor: r.firstFactor === true,
    conditions: conditions(r.conditions),
    action,
    authnMethods: strs(result.authnMethods),
  };
}

export function normalizePolicy(raw: unknown): AccessPolicy {
  const p = obj(raw);
  const meta = obj(p.meta);
  return {
    id: String(p.id ?? ""),
    name: String(p.name ?? "Untitled policy"),
    description: p.description ? String(p.description) : undefined,
    state: meta.state ? String(meta.state) : undefined,
    predefined: meta.predefined === true,
    enforcementType: meta.enforcementType ? String(meta.enforcementType) : undefined,
    subscriptionsNeeded: strs(obj(p.validations).subscriptionsNeeded),
    rules: (Array.isArray(p.rules) ? p.rules : []).map(normalizeRule),
  };
}

/** Back to the GET shape, for saving the practice tenant's edited draft. */
export function toApiRules(rules: PolicyRule[]): Record<string, unknown>[] {
  return rules.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description ?? "",
    alwaysRun: r.alwaysRun,
    firstFactor: r.firstFactor,
    conditions: r.conditions.map((c) => ({
      type: c.type,
      ...(c.attributes.length ? { attributes: c.attributes } : {}),
      ...(c.opCode !== undefined ? { opCode: c.opCode } : {}),
      ...(c.values !== undefined ? { values: c.values } : {}),
      ...(c.enabled !== undefined ? { enabled: c.enabled } : {}),
    })),
    result: { action: r.action, serverSideActions: [], authnMethods: r.authnMethods },
  }));
}
