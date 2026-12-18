/**
 * Data privacy & consent model (Phase 7.4). Field meanings are IBM's, from the reference for
 * getpurposes, getconsents, getprivacyrules and getpolicy (GET /config/v1.0/privacy/...).
 * Times are epoch seconds.
 */

type Json = Record<string, unknown>;

/** getpurposes: "Purpose state: 0=draft, 1=active, 2=canceled, 3=expired." */
export const PURPOSE_STATE: Record<number, string> = { 0: "Draft", 1: "Active", 2: "Canceled", 3: "Expired" };
/** getconsents: "1 - Consent allow, 2 - Consent deny, 3 - Opt in, 4 - Opt out, 5 - Transparency" */
export const CONSENT_STATE: Record<number, string> = { 1: "Allow", 2: "Deny", 3: "Opt in", 4: "Opt out", 5: "Transparency" };
/** getprivacyrules: "do_not_show : 1, transparency : 2, opt_in_out : 3, consent : 4". Labels follow the console. */
export const LEGAL_CATEGORY: Record<number, string> = { 1: "Don't show a consent prompt", 2: "Transparency", 3: "Opt in or opt out", 4: "Consent (allow or deny)" };
export type RuleDecision = "ALLOW" | "DENY" | "ASSENT_IMPLICIT" | "ASSENT_EXPLICIT";
export const RULE_DECISIONS: RuleDecision[] = ["ALLOW", "DENY", "ASSENT_IMPLICIT", "ASSENT_EXPLICIT"];
export const DECISION_LABEL: Record<RuleDecision, string> = { ALLOW: "Allow", DENY: "Deny", ASSENT_IMPLICIT: "Implicit consent", ASSENT_EXPLICIT: "Explicit consent" };

export interface PurposeView {
  id: string;
  name: string;
  state: number;
  category: string;
  tags: string[];
  accessTypes: string[];
  attributes: { id: string; mandatory: boolean }[];
  /** Days a consent is valid for by default. */
  defaultConsentDuration?: number;
  /** "whether attributes can continue to be accessed under consent to previous version". */
  previousConsentApply: boolean;
  activeVersion?: number;
}

export interface RuleCondition {
  purposeId?: string;
  accessTypeId?: string;
  attributeId?: string;
  purposeTag?: string;
  isExternalSubject?: boolean;
  subjectGroup?: string;
  geography?: { continentCode?: string; countryCode?: string; subdivisionOneCode?: string; subdivisionTwoCode?: string };
}

export interface RuleView {
  id: string;
  name: string;
  description?: string;
  legalCategory: number;
  decision: RuleDecision;
  /** A script "supersedes" the result; Verify Studio can't run it. */
  hasScript: boolean;
  assentUIDefault: boolean;
  discloseable: boolean;
  startTime?: number;
  endTime?: number;
  conditions: RuleCondition[];
}

export interface ConsentView {
  purposeId: string;
  purposeVersion?: number;
  accessTypeId?: string;
  attributeId?: string;
  state: number;
  startTime?: number;
  endTime?: number;
}

const str = (v: unknown) => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const arr = (v: unknown): Json[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Json[]) : []);

/** List responses: IBM documents `results` for rules; the live tenant answers `rules`. */
export function listOf(data: unknown, ...keys: string[]): Json[] {
  if (Array.isArray(data)) return arr(data);
  const d = (data ?? {}) as Json;
  for (const k of keys) if (Array.isArray(d[k])) return arr(d[k]);
  return [];
}

export function toPurposeView(p: Json): PurposeView {
  return {
    id: str(p.id),
    name: str(p.name) || str(p.id),
    state: num(p.state) ?? 0,
    category: str(p.category) || "default",
    tags: Array.isArray(p.tags) ? p.tags.map(str) : [],
    accessTypes: arr(p.accessTypes).map((a) => str(a.id)),
    attributes: arr(p.attributes).map((a) => ({ id: str(a.id), mandatory: a.mandatory === true })),
    defaultConsentDuration: num(p.defaultConsentDuration),
    previousConsentApply: p.previousConsentApply === true,
    activeVersion: num(p.activeVersion),
  };
}

function toCondition(c: Json): RuleCondition {
  const out: RuleCondition = {};
  for (const k of ["purposeId", "accessTypeId", "attributeId", "purposeTag", "subjectGroup"] as const) if (str(c[k])) out[k] = str(c[k]);
  if (typeof c.isExternalSubject === "boolean") out.isExternalSubject = c.isExternalSubject;
  const g = (c.geography ?? {}) as Json;
  const geo = Object.fromEntries(["continentCode", "countryCode", "subdivisionOneCode", "subdivisionTwoCode"].filter((k) => str(g[k])).map((k) => [k, str(g[k]).toUpperCase()]));
  if (Object.keys(geo).length) out.geography = geo;
  return out;
}

export function toRuleView(r: Json): RuleView {
  const d = (r.decision ?? {}) as Json;
  const res = str(d.result).toUpperCase();
  return {
    id: str(r.id),
    name: str(r.name) || str(r.id),
    description: str(r.description) || undefined,
    legalCategory: num(r.legalCategory) ?? 4,
    // getprivacyrules: result "default": "ALLOW".
    decision: (RULE_DECISIONS as string[]).includes(res) ? (res as RuleDecision) : "ALLOW",
    hasScript: !!str(d.script),
    assentUIDefault: r.assentUIDefault === true,
    discloseable: r.discloseable !== false,
    startTime: num(r.startTime),
    endTime: num(r.endTime),
    conditions: arr(r.conditions).map(toCondition),
  };
}

export function toConsentView(c: Json): ConsentView {
  return {
    purposeId: str(c.purposeId),
    purposeVersion: num(c.purposeVersion),
    accessTypeId: str(c.accessTypeId) || undefined,
    attributeId: str(c.attributeId) || undefined,
    state: num(c.state) ?? 0,
    startTime: num(c.startTime),
    endTime: num(c.endTime),
  };
}

/** A rule's lifetime: IBM "If not set, ... the expiration time is left blank, and implies that the rule never expires." */
export function ruleLifetime(r: RuleView, now: number): "active" | "pending" | "expired" {
  if (r.startTime !== undefined && r.startTime > now) return "pending";
  if (r.endTime !== undefined && r.endTime > 0 && r.endTime <= now) return "expired";
  return "active";
}

/** Consent counts per purpose and state. Consent records stay on the server; only counts leave it. */
export interface ConsentSummary {
  purposeId: string;
  byState: Record<string, number>;
  expired: number;
}

export function summarizeConsents(consents: ConsentView[], now: number): ConsentSummary[] {
  const map = new Map<string, ConsentSummary>();
  for (const c of consents) {
    const s = map.get(c.purposeId) ?? { purposeId: c.purposeId, byState: {}, expired: 0 };
    const label = CONSENT_STATE[c.state] ?? `State ${c.state}`;
    s.byState[label] = (s.byState[label] ?? 0) + 1;
    if (c.endTime !== undefined && c.endTime > 0 && c.endTime <= now) s.expired += 1;
    map.set(c.purposeId, s);
  }
  return [...map.values()];
}
