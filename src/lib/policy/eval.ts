/**
 * What-if evaluation of one access policy, following IBM's "Managing access policies
 * through APIs":
 * - "Rules are evaluated on a first-match basis. When a match of all conditions in a rule
 *   evaluates to true, the result of the rule is returned ... No further processing."
 * - alwaysRun rules are "evaluated in addition to the first-matched set of rules ... the
 *   most restrictive action is applied".
 * - Operators: EQ "All of the values are present", NEQ "None of the values are present",
 *   IN "One or more of the values are present", MATCH / NOMATCH for ipAddress.
 * - A policy needing a subscription the tenant lacks "is skipped. A multi-factor
 *   authentication (MFA) decision is returned."
 * Where IBM doesn't say (override actions, factor lifetime, risk signals) the trace says so.
 */
import type { AttributeTrace, ConditionOutcome, PolicyCondition, PolicyRule, RuleTrace, SimContext, SimResult, AccessPolicy } from "@/lib/policy/types";
import { ipMatches } from "@/lib/policy/ip";
import { timeMatches } from "@/lib/policy/time";

/** Higher is more restrictive. Overrides are handled separately. */
const RANK: Record<string, number> = { ACTION_ALLOW: 1, ACTION_MFA_PER_SESSION: 2, ACTION_MFA_ALWAYS: 3, ACTION_DENY: 4 };
export const isOverride = (a: string) => a.endsWith("_OVERRIDE");
export const POLICY_SKIPPED = "MFA (policy skipped)";

const lower = (xs: string[]) => xs.map((x) => x.toLowerCase());

function setOp(op: string, want: string[], have: string[] | undefined, label: string): AttributeTrace {
  const h = lower(have ?? []);
  const w = lower(want);
  const sent = have && have.length ? `sent ${have.join(", ")}` : "not sent (treated as no value)";
  const present = w.filter((v) => h.includes(v));
  let outcome: ConditionOutcome;
  switch (op.toUpperCase()) {
    case "EQ":
      outcome = present.length === w.length ? "match" : "no-match";
      return { label: `${label} has all of ${want.join(", ")}`, outcome, why: sent };
    case "NEQ":
    case "NOT IN":
      outcome = present.length === 0 ? "match" : "no-match";
      return { label: `${label} has none of ${want.join(", ")}`, outcome, why: sent };
    case "IN":
      outcome = present.length > 0 ? "match" : "no-match";
      return { label: `${label} is one of ${want.join(", ")}`, outcome, why: sent };
    default:
      return { label: `${label} ${op} ${want.join(", ")}`, outcome: "unknown", why: `The simulator doesn't model operator ${op}.` };
  }
}

function factorAge(rule: PolicyCondition, ctx: SimContext): AttributeTrace[] {
  return rule.attributes
    .filter((a) => a.name !== "reauthPerDevice")
    .map((a) => {
      const limit = Number(a.values[0]);
      const age = ctx.factorAgeSeconds?.[a.name] ?? ctx.factorAgeSeconds?.anyFactor;
      const expired = age === undefined || age > limit;
      return {
        label: `${a.name} done in the last ${limit} s`,
        // The rule fires (asks for MFA again) when the factor is older than its validity.
        outcome: expired ? "match" : "no-match",
        why: age === undefined ? "Not done in this session: the rule applies." : `Done ${age} s ago${expired ? ": expired, the rule applies." : ": still valid."}`,
      } as AttributeTrace;
    });
}

export function evalCondition(c: PolicyCondition, ctx: SimContext): AttributeTrace[] {
  switch (c.type) {
    case "contextAttributes":
      return c.attributes.map((a) => setOp(a.opCode, a.values, ctx.context[a.name], a.name));
    case "subjectAttributes":
      return c.attributes.map((a) => setOp(a.opCode, a.values, ctx.subject[a.name], a.name));
    case "location":
      return c.attributes.map((a) => setOp(a.opCode, a.values, a.name === "city" ? (ctx.city ? [ctx.city] : []) : ctx.country ? [ctx.country] : [], a.name));
    case "ipAddress": {
      const r = ipMatches(ctx.ip, c.values ?? []);
      const op = (c.opCode ?? "MATCH").toUpperCase();
      const label = `IP ${op === "NOMATCH" ? "is none of" : "is one of"} ${(c.values ?? []).join(", ")}`;
      if (r === null) return [{ label, outcome: "unknown", why: ctx.ip ? `Can't compare ${ctx.ip} (IPv4 only here).` : "No IP given." }];
      const hit = op === "NOMATCH" ? !r : r;
      return [{ label, outcome: hit ? "match" : "no-match", why: `IP ${ctx.ip}` }];
    }
    case "timeAttributes":
      return [timeMatches(c.attributes, ctx.timeUtc)];
    case "factorLifetimeAttributes":
      return factorAge(c, ctx);
    case "geoLocation":
    case "trusteer":
      return [{ label: c.type === "trusteer" ? "New device (Trusteer)" : "Location history", outcome: "unknown", why: "Decided by Verify's risk signals at sign-in; the simulator can't know them." }];
    default:
      return [{ label: c.type, outcome: "unknown", why: `The simulator doesn't model ${c.type} conditions.` }];
  }
}

function evalRule(r: PolicyRule, ctx: SimContext): RuleTrace {
  const attributes = r.conditions.flatMap((c) => evalCondition(c, ctx));
  const status = attributes.some((a) => a.outcome === "no-match")
    ? "not-matched"
    : attributes.some((a) => a.outcome === "unknown")
      ? "unknown"
      : "matched";
  return { ruleId: r.id, ruleName: r.name, alwaysRun: r.alwaysRun, action: r.action, status, attributes };
}

export function simulatePolicy(policy: AccessPolicy, ctx: SimContext): SimResult {
  const notes: string[] = [];
  const missingSubs = ctx.subscriptions ? policy.subscriptionsNeeded.filter((s) => !ctx.subscriptions!.includes(s)) : [];
  if (missingSubs.length) {
    notes.push(`The policy needs ${missingSubs.join(", ")}, which the tenant doesn't have. IBM: "the policy is skipped. A multi-factor authentication (MFA) decision is returned."`);
    return { decision: POLICY_SKIPPED, alwaysRunMatches: [], rules: [], notes };
  }

  const traces: RuleTrace[] = [];
  let first: RuleTrace | undefined;
  let blocked = false;
  for (const r of policy.rules) {
    if (r.alwaysRun) {
      traces.push(evalRule(r, ctx));
      continue;
    }
    if (first || blocked) {
      traces.push({ ruleId: r.id, ruleName: r.name, alwaysRun: false, action: r.action, status: "skipped", attributes: [] });
      continue;
    }
    const t = evalRule(r, ctx);
    traces.push(t);
    if (t.status === "matched") first = t;
    if (t.status === "unknown") blocked = true;
  }

  const always = traces.filter((t) => t.alwaysRun && t.status === "matched");
  if (traces.some((t) => t.alwaysRun && t.status === "unknown")) notes.push("An alwaysRun rule couldn't be simulated; it might change the result.");
  if (blocked) {
    notes.push("A rule couldn't be simulated before any rule matched, so the outcome depends on a signal only Verify knows at sign-in.");
    return { decision: "UNDETERMINED", alwaysRunMatches: always.map((t) => t.ruleName), rules: traces, notes };
  }
  if (!first) notes.push("No rule matched. Every policy should end with a rule that has no conditions (IBM's default rule is always last).");

  const override = always.find((t) => isOverride(String(t.action)));
  let decision: string = first ? String(first.action) : "ACTION_DENY";
  for (const t of always) if (!isOverride(String(t.action)) && (RANK[String(t.action)] ?? 0) > (RANK[decision] ?? 0)) decision = String(t.action);
  if (override) {
    decision = String(override.action);
    notes.push(`"${override.ruleName}" uses ${override.action}. IBM doesn't spell out how override actions combine; the simulator assumes the override replaces the result.`);
  }
  if (policy.rules.some((r) => r.firstFactor)) notes.push("Rules marked firstFactor run before the user signs in, so subject attributes aren't known yet.");
  return { decision, firstMatch: first?.ruleName, alwaysRunMatches: always.map((t) => t.ruleName), rules: traces, notes };
}

/** Rules that can never be reached because an earlier non-alwaysRun rule has no conditions. */
export function unreachableRules(policy: AccessPolicy): string[] {
  const i = policy.rules.findIndex((r) => !r.alwaysRun && r.conditions.length === 0);
  if (i < 0) return [];
  return policy.rules.slice(i + 1).filter((r) => !r.alwaysRun).map((r) => r.name);
}
