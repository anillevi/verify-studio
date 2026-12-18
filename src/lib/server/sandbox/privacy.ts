/**
 * Practice-tenant data privacy (Phase 7.4): purposes, access types, rules, the default policy
 * and consent records, shaped like IBM's getpurposes / getprivacyrules / getpolicy / getconsents.
 * Purposes follow IBM's own shopping-cart example ("Shipping", "Profile management") plus Marketing.
 */

type Json = Record<string, unknown>;

export interface SandboxPrivacy {
  purposes: Json[];
  accessTypes: { id: string; name: string }[];
  rules: Json[];
  policy: { id: "default"; version: number; ruleList: string[] };
  consents: Json[];
  /** Data usage approvals asked through the practice API. */
  approvals: number;
}

export const MARKETING_PURPOSE_ID = "marketing";
export const EU_RULE_ID = "rule-eu-marketing";
export const GENERAL_RULE_ID = "rule-general";
export const SHIPPING_RULE_ID = "rule-shipping";

const T0 = 1764547200; // 2025-12-01

function purpose(id: string, name: string, tags: string[], attrs: string[], over: Json = {}): Json {
  return {
    id,
    name,
    version: 1,
    description: `Use of ${attrs.join(", ")} for ${name.toLowerCase()}.`,
    state: 1,
    defaultConsentDuration: 365,
    previousConsentApply: false,
    tags,
    category: "default",
    accessTypes: [{ id: "default" }],
    attributes: attrs.map((a) => ({ id: a, accessTypes: [{ id: "default" }], mandatory: false, retentionPeriod: 365 })),
    latestVersion: 1,
    activeVersion: 1,
    hasDraft: false,
    lastModifiedTime: T0,
    ...over,
  };
}

function rule(id: string, name: string, legalCategory: number, result: string, conditions: Json[], over: Json = {}): Json {
  return { id, name, description: "", startTime: T0, discloseable: true, assentUIDefault: false, legalCategory, tags: [], decision: { result }, conditions, ...over };
}

export function generalRule(): Json {
  // The catch-all rule: no conditions, so "the rule is always triggered". Transparency with implicit
  // consent: users are told, and approved unless they denied.
  return rule(GENERAL_RULE_ID, "General notice", 2, "ASSENT_IMPLICIT", [], { description: "Default for everything else: tell users, approve unless they said no." });
}

export function euMarketingRule(fixed: boolean): Json {
  return rule(EU_RULE_ID, "EU marketing opt-in", 3, fixed ? "ASSENT_EXPLICIT" : "ALLOW", [{ id: "c1", purposeId: MARKETING_PURPOSE_ID, geography: { continentCode: "EU" } }], {
    assentUIDefault: !fixed,
    description: "Marketing in the EU needs an opt-in the user chose.",
  });
}

export function shippingRule(): Json {
  return rule(SHIPPING_RULE_ID, "Shipping notices", 2, "ASSENT_IMPLICIT", [{ id: "c1", purposeId: "shipping" }], { description: "Tell users their address and email are used to ship orders." });
}

function consent(id: string, subjectId: string, purposeId: string, state: number, attributeId: string): Json {
  return { id, version: 1, subjectId, purposeId, purposeVersion: 1, isExternalSubject: false, isGlobal: false, attributeId, accessTypeId: "default", state, createdTime: T0, lastModifiedTime: T0, startTime: T0 };
}

const BASE_PURPOSES = () => [
  purpose("shipping", "Shipping", ["orders"], ["email", "homeAddress"]),
  purpose("profile-management", "Profile management", ["profile"], ["given_name", "family_name"]),
  purpose(MARKETING_PURPOSE_ID, "Marketing", ["marketing"], ["email"]),
];

const BASE_CONSENTS = () => [
  consent("cons-1", "demo-u-elena", "shipping", 1, "email"),
  consent("cons-2", "demo-u-marcus", MARKETING_PURPOSE_ID, 4, "email"),
  consent("cons-3", "demo-u-priya", MARKETING_PURPOSE_ID, 3, "email"),
];

/** A healthy setup: specific rules first, the general rule last. */
export function defaultPrivacy(): SandboxPrivacy {
  const rules = [shippingRule(), euMarketingRule(true), generalRule()];
  return {
    purposes: BASE_PURPOSES(),
    accessTypes: [{ id: "default", name: "default" }],
    rules,
    policy: { id: "default", version: 1, ruleList: [SHIPPING_RULE_ID, EU_RULE_ID, GENERAL_RULE_ID] },
    consents: BASE_CONSENTS(),
    approvals: 0,
  };
}

/** Scenario "marketing-consent-bypass": the general rule comes first; the EU rule allows and is pre-ticked. */
export function bypassPrivacy(): SandboxPrivacy {
  const p = defaultPrivacy();
  p.rules = [shippingRule(), euMarketingRule(false), generalRule()];
  p.policy.ruleList = [GENERAL_RULE_ID, SHIPPING_RULE_ID, EU_RULE_ID];
  return p;
}
