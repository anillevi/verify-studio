/**
 * Access policy model (GET /v5.0/policyvault/accesspolicy). Field names follow IBM's API
 * reference (Policy_0, AccessPolicyRule_0, AccessPolicyResult_0) and "Managing access
 * policies through APIs". The GET returns conditions as an array of { type, ... }; the
 * documented POST body uses an object keyed by type. normalizePolicy accepts both.
 */

export const POLICY_ACTIONS = [
  "ACTION_ALLOW",
  "ACTION_MFA_PER_SESSION",
  "ACTION_MFA_ALWAYS",
  "ACTION_DENY",
  "ACTION_ALLOW_OVERRIDE",
  "ACTION_MFA_OVERRIDE",
  "ACTION_DENY_OVERRIDE",
] as const;
export type PolicyAction = (typeof POLICY_ACTIONS)[number] | string;

export interface PolicyAttribute {
  name: string;
  opCode: string;
  values: string[];
}

/** One condition block. type is the documented key: contextAttributes, subjectAttributes, ipAddress, ... */
export interface PolicyCondition {
  type: string;
  attributes: PolicyAttribute[];
  /** ipAddress has opCode and values directly. */
  opCode?: string;
  values?: string[];
  /** geoLocation and trusteer have enabled. */
  enabled?: boolean;
}

export interface PolicyRule {
  id: string;
  name: string;
  description?: string;
  alwaysRun: boolean;
  firstFactor: boolean;
  conditions: PolicyCondition[];
  action: PolicyAction;
  authnMethods: string[];
}

export interface AccessPolicy {
  id: string;
  name: string;
  description?: string;
  /** meta.state: IDLE, DRAFT, DRY or ACTIVE. */
  state?: string;
  predefined: boolean;
  /** meta.enforcementType, e.g. fedSSO or nativeApp. */
  enforcementType?: string;
  /** validations.subscriptionsNeeded, e.g. mdm.subscription. */
  subscriptionsNeeded: string[];
  rules: PolicyRule[];
}

/** The sign-in being simulated. Everything is optional: missing means "not known". */
export interface SimContext {
  /** contextAttributes: devicePlatform, deviceCompliance, scope, client_type, HTTP headers... */
  context: Record<string, string[]>;
  /** subjectAttributes: realmName, groupIds, email, custom attributes... */
  subject: Record<string, string[]>;
  ip?: string;
  country?: string;
  city?: string;
  /** ISO local time "YYYY-MM-DDTHH:mm" in UTC; time rules convert to their timeZone. */
  timeUtc?: string;
  /** Seconds since each factor (or anyFactor) was last completed. Missing = never in this session. */
  factorAgeSeconds?: Record<string, number>;
  /** Subscriptions the tenant has, e.g. mdm.subscription. Undefined = assume all. */
  subscriptions?: string[];
}

export type ConditionOutcome = "match" | "no-match" | "unknown";

export interface AttributeTrace {
  label: string;
  outcome: ConditionOutcome;
  why: string;
}

export interface RuleTrace {
  ruleId: string;
  ruleName: string;
  alwaysRun: boolean;
  action: PolicyAction;
  /** evaluated: conditions checked; skipped: an earlier rule already matched; unreachable: after a catch-all. */
  status: "matched" | "not-matched" | "unknown" | "skipped";
  attributes: AttributeTrace[];
}

export interface SimResult {
  /** Final decision, or "UNDETERMINED" when a condition couldn't be simulated before any match. */
  decision: PolicyAction | "UNDETERMINED";
  firstMatch?: string;
  alwaysRunMatches: string[];
  rules: RuleTrace[];
  notes: string[];
}
