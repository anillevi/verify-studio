/**
 * Practice-tenant access policies. Presets mirror IBM's built-in policies as the live
 * tenant returns them from GET /v5.0/policyvault/accesspolicy (same names, rule shapes,
 * meta.predefined true, validations.subscriptionsNeeded). The lab policy for scenario
 * "policy-rule-order" has two seeded bugs: rule order and an inverted IP operator.
 */
export const ANY_FACTOR = "urn:ibm:security:authentication:asf:macotp";
export const WORKFORCE_POLICY_ID = "pol-workforce";
export const OFFICE_RANGE = "10.20.0.0/16";

type Json = Record<string, unknown>;

const result = (action: string) => ({ action, serverSideActions: [], authnMethods: [ANY_FACTOR] });
const rule = (id: string, name: string, action: string, conditions: Json[] = [], alwaysRun = false): Json => ({
  id,
  name,
  description: "",
  alwaysRun,
  firstFactor: false,
  conditions,
  result: result(action),
});
const ctx = (name: string, values: string[], opCode = "IN") => ({ type: "contextAttributes", attributes: [{ name, values, opCode }] });
const groups = (values: string[], opCode = "IN") => ({ type: "subjectAttributes", attributes: [{ name: "groupIds", values, opCode }] });
const ip = (values: string[], opCode: "MATCH" | "NOMATCH") => ({ type: "ipAddress", opCode, values });

export interface SandboxPolicyRecord {
  id: string;
  name: string;
  description: string;
  predefined?: boolean;
  state?: string;
  enforcementType?: string;
  subscriptionsNeeded?: string[];
  /** Rules in the GET shape. */
  rules?: Json[];
  revision?: number;
}

const preset = (id: string, name: string, rules: Json[], mdm = false): SandboxPolicyRecord => ({
  id,
  name,
  description: name,
  predefined: true,
  state: "ACTIVE",
  enforcementType: "fedSSO",
  subscriptionsNeeded: mdm ? ["mdm.subscription"] : [],
  rules,
  revision: 1,
});

export function presetPolicies(): SandboxPolicyRecord[] {
  return [
    preset("pol-default", "Allow access from all devices", [rule("100", "allow_all", "ACTION_ALLOW")]),
    preset("pol-mfa-always", "Always require 2FA in all devices", [rule("100", "mfa_always", "ACTION_MFA_ALWAYS")]),
    preset("pol-mfa-session", "Require 2FA each session in all devices", [rule("100", "mfa_per_session", "ACTION_MFA_PER_SESSION")]),
    preset(
      "pol-desktop-compliant",
      "Allow access from desktops and compliant mobile devices; block otherwise",
      [
        rule("1", "allow_compliant_mobile", "ACTION_ALLOW", [
          { type: "contextAttributes", attributes: [
            { name: "deviceCompliance", values: ["COMPLIANT"], opCode: "IN" },
            { name: "devicePlatform", values: ["IOS", "ANDROID", "OTHER_MOBILE"], opCode: "IN" },
          ] },
        ]),
        rule("2", "allow_desktop", "ACTION_ALLOW", [ctx("devicePlatform", ["MACOS", "WINDOWS", "OTHER_DESKTOP"])]),
        rule("100", "deny_otherwise", "ACTION_DENY"),
      ],
      true,
    ),
  ];
}

/** Healthy custom policy: admins MFA, contractors only from the office, everyone else per-session MFA. */
export function workforcePolicy(buggy: boolean): SandboxPolicyRecord {
  const admins = rule("2", "mfa_admins", "ACTION_MFA_ALWAYS", [groups(["grp-admins"])]);
  const employees = rule("1", "allow_employees", "ACTION_ALLOW", [groups(["grp-all"])]);
  const contractors = rule("3", "block_contractors_offsite", "ACTION_DENY", [groups(["grp-partner"]), ip([OFFICE_RANGE], buggy ? "MATCH" : "NOMATCH")]);
  return {
    id: WORKFORCE_POLICY_ID,
    name: "Workforce apps",
    description: "Admins always MFA; contractors only from the office; employees allowed.",
    predefined: false,
    state: "ACTIVE",
    enforcementType: "fedSSO",
    subscriptionsNeeded: [],
    rules: buggy
      ? [employees, admins, contractors, rule("100", "mfa_otherwise", "ACTION_MFA_PER_SESSION")]
      : [admins, contractors, employees, rule("100", "mfa_otherwise", "ACTION_MFA_PER_SESSION")],
    revision: 3,
  };
}

/** GET shape of one policy. */
export function policyJson(p: SandboxPolicyRecord): Json {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    rules: p.rules ?? [],
    meta: {
      state: p.state ?? "ACTIVE",
      predefined: Boolean(p.predefined),
      enforcementType: p.enforcementType ?? "fedSSO",
      revision: p.revision ?? 1,
      scope: ["administrators"],
    },
    validations: { subscriptionsNeeded: p.subscriptionsNeeded ?? [] },
  };
}
