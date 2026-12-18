/**
 * Data usage approval simulator (Phase 7.4). Runs in the browser and in lab checks.
 *
 * IBM semantics used (quoted from "Managing privacy rules" / "Managing the privacy policy"):
 * - "The privacy policy defines the sequence in which the rules are checked"; "The default rule is
 *   always the last rule in the sequence."
 * - "All the conditions in a condition set, must be met to trigger the rule. Any one of the
 *   condition sets can trigger the rule. If no conditions are set, the rule is always triggered."
 * - "Explicit consent requires that the user explicitly gives consent. Implicit consent assumes that
 *   the user consents if they did not explicitly deny the consent. Allow and Deny are explicit
 *   decisions that are made by this rule regardless of the user's consent."
 * - Re-consent: "Require users to re-consent: The previous consent no longer applies".
 * Assumption (flagged in the UI): the first rule that triggers decides. IBM says rules are checked
 * in sequence and shows a country rule placed before a general one, but doesn't say it outright.
 */
import type { PurposeView, RuleCondition, RuleDecision, RuleView } from "@/lib/privacy/model";
import { CONSENT_STATE, DECISION_LABEL, LEGAL_CATEGORY, ruleLifetime } from "@/lib/privacy/model";

export interface DuaRequest {
  purposeId: string;
  /** IBM: "If not provided the default accessTypeId is used." */
  accessTypeId?: string;
  attributeId?: string;
  continentCode?: string;
  countryCode?: string;
  isExternalSubject?: boolean;
  groups?: string[];
  /** The user's existing consent for this purpose, if any (a hypothetical on live tenants). */
  consent?: { state: number; purposeVersion?: number; expired?: boolean };
}

export interface TraceStep {
  ruleId: string;
  name: string;
  status: "skipped-inactive" | "no-match" | "triggered" | "not-reached";
  why: string;
}

export interface DuaResult {
  outcome: "approved" | "denied" | "consent-required" | "unusable" | "no-rule";
  decidedBy?: { ruleId: string; name: string; decision: RuleDecision; legalCategory: number; assentUIDefault: boolean; hasScript: boolean };
  explanation: string;
  trace: TraceStep[];
}

function condMatches(c: RuleCondition, req: DuaRequest, purpose: PurposeView | undefined): string | null {
  const access = req.accessTypeId || "default";
  if (c.purposeId && c.purposeId !== req.purposeId) return `purpose is ${req.purposeId}, not ${c.purposeId}`;
  if (c.accessTypeId && c.accessTypeId !== access) return `access type is ${access}, not ${c.accessTypeId}`;
  if (c.attributeId && c.attributeId !== req.attributeId) return `attribute isn't ${c.attributeId}`;
  if (c.purposeTag && !(purpose?.tags ?? []).includes(c.purposeTag)) return `purpose has no tag "${c.purposeTag}"`;
  if (c.isExternalSubject !== undefined && c.isExternalSubject !== !!req.isExternalSubject) return c.isExternalSubject ? "user isn't external" : "user is external";
  if (c.subjectGroup && !(req.groups ?? []).includes(c.subjectGroup)) return `user isn't in group ${c.subjectGroup}`;
  const g = c.geography;
  if (g?.continentCode && g.continentCode !== (req.continentCode ?? "").toUpperCase()) return `continent isn't ${g.continentCode}`;
  if (g?.countryCode && g.countryCode !== (req.countryCode ?? "").toUpperCase()) return `country isn't ${g.countryCode}`;
  if (g?.subdivisionOneCode || g?.subdivisionTwoCode) return "region conditions aren't simulated";
  return null;
}

/** null when the rule triggers, else why not. */
export function ruleTriggers(rule: RuleView, req: DuaRequest, purpose?: PurposeView): string | null {
  if (rule.conditions.length === 0) return null;
  const misses: string[] = [];
  for (const c of rule.conditions) {
    const miss = condMatches(c, req, purpose);
    if (!miss) return null;
    misses.push(miss);
  }
  return misses.join("; or ");
}

const GIVEN = new Set([1, 3]); // Allow, Opt in
const REFUSED = new Set([2, 4]); // Deny, Opt out

/** Order the policy's rules; rules not in the policy aren't checked. */
export function policyRules(ruleList: string[], rules: RuleView[]): RuleView[] {
  const byId = new Map(rules.map((r) => [r.id, r]));
  return ruleList.map((id) => byId.get(id)).filter((r): r is RuleView => !!r);
}

export function simulateDua(req: DuaRequest, ordered: RuleView[], purposes: PurposeView[], now: number): DuaResult {
  const purpose = purposes.find((p) => p.id === req.purposeId);
  const trace: TraceStep[] = [];
  if (purpose && purpose.state !== 1) {
    return { outcome: "unusable", explanation: `The purpose is ${purpose.state === 0 ? "a draft, not published" : purpose.state === 2 ? "canceled and cannot be used" : "an expired version"}.`, trace };
  }
  let decided: RuleView | undefined;
  for (const r of ordered) {
    if (decided) {
      trace.push({ ruleId: r.id, name: r.name, status: "not-reached", why: `"${decided.name}" already decided.` });
      continue;
    }
    const life = ruleLifetime(r, now);
    if (life !== "active") {
      trace.push({ ruleId: r.id, name: r.name, status: "skipped-inactive", why: life === "pending" ? "Not active yet." : "Rule lifetime has expired." });
      continue;
    }
    const miss = ruleTriggers(r, req, purpose);
    if (miss) trace.push({ ruleId: r.id, name: r.name, status: "no-match", why: miss });
    else {
      trace.push({ ruleId: r.id, name: r.name, status: "triggered", why: r.conditions.length ? "All conditions in a condition set match." : "No conditions: always triggered." });
      decided = r;
    }
  }
  if (!decided) return { outcome: "no-rule", explanation: "No rule in the policy triggers. IBM doesn't document the result for this case.", trace };

  const decidedBy = { ruleId: decided.id, name: decided.name, decision: decided.decision, legalCategory: decided.legalCategory, assentUIDefault: decided.assentUIDefault, hasScript: decided.hasScript };
  const prefix = `"${decided.name}" decides: ${DECISION_LABEL[decided.decision]} (${LEGAL_CATEGORY[decided.legalCategory] ?? "unknown type"}).`;
  const script = decided.hasScript ? " This rule has a script, which IBM says supersedes the result; Verify Studio can't run it." : "";
  if (decided.decision === "ALLOW") return { outcome: "approved", decidedBy, explanation: `${prefix} Allow applies regardless of the user's consent.${script}`, trace };
  if (decided.decision === "DENY") return { outcome: "denied", decidedBy, explanation: `${prefix} Deny applies regardless of the user's consent.${script}`, trace };

  const c = req.consent;
  let state = c?.state;
  let note = "";
  if (c && c.expired) {
    state = undefined;
    note = " The user's consent has expired.";
  } else if (c && purpose && c.purposeVersion !== undefined && purpose.activeVersion !== undefined && c.purposeVersion < purpose.activeVersion && !purpose.previousConsentApply) {
    state = undefined;
    note = ` The consent was for version ${c.purposeVersion}; the purpose requires re-consent, so it no longer applies.`;
  }
  const label = state !== undefined ? CONSENT_STATE[state] ?? `state ${state}` : "none";
  if (state !== undefined && REFUSED.has(state)) return { outcome: "denied", decidedBy, explanation: `${prefix} The user's answer is ${label}.${note}${script}`, trace };
  if (decided.decision === "ASSENT_IMPLICIT") return { outcome: "approved", decidedBy, explanation: `${prefix} Implicit consent: approved because the user hasn't denied (consent: ${label}).${note}${script}`, trace };
  if (state !== undefined && GIVEN.has(state)) return { outcome: "approved", decidedBy, explanation: `${prefix} The user explicitly gave consent (${label}).${note}${script}`, trace };
  return { outcome: "consent-required", decidedBy, explanation: `${prefix} Explicit consent and the user hasn't given it (consent: ${label}), so the app must ask first.${note}${script}`, trace };
}
