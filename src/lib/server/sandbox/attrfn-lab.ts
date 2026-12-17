/**
 * Practice-tenant attributes with functions, for the attribute-function labs.
 * Each lab ships an attribute whose function is wrong in a way admins hit in
 * real tenants; checks re-run the offline engine on the saved function.
 *
 *  attrfn-claim-mapping: "department_code" (string) maps department to a short
 *    code for an app's claim. It uses replace(), which the tenant doesn't have
 *    ("undeclared reference to 'replace'"), so every SSO gets no value.
 *  attrfn-missing-values: "app_roles" (string[]) builds roles from groups but
 *    reads user.groups directly, so users with no groups fail ("no such key").
 *    It also uses size() into a string attribute and gets "3.0".
 */
import { runAttributeFunction, type AttrDatatype } from "@/lib/attrfn/run";

export interface SandboxAttribute {
  id: string;
  name: string;
  description: string;
  scope: "tenant";
  sourceType: "static";
  datatype: AttrDatatype;
  value: string;
  tags: string[];
  function: { custom: string };
}

export const DEPT_ATTR = "attr-dept-code";
export const ROLES_ATTR = "attr-app-roles";

/** Expected codes for the claim-mapping lab (department → code). */
export const DEPT_CODES: Record<string, string> = {
  "Platform Engineering": "PLATFORM_ENGINEERING",
  "Enterprise Sales": "ENTERPRISE_SALES",
  "IAM & Zero Trust": "IAM_ZERO_TRUST",
  "Partner Ops": "PARTNER_OPS",
};

const ENT = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";

export function deptAttr(broken: boolean): SandboxAttribute {
  return {
    id: DEPT_ATTR,
    name: "department_code",
    description: "Department as an upper-case code for the HR portal's 'dept' claim.",
    scope: "tenant",
    sourceType: "static",
    datatype: "string",
    value: "",
    tags: ["sso"],
    function: {
      custom: broken
        ? `user["${ENT}"].department.toUpper().replace(" ", "_")`
        : `user["${ENT}"].department.toUpper().matchAndReplaceAll("[^A-Z]+", "_")`,
    },
  };
}

export function rolesAttr(broken: boolean): SandboxAttribute {
  return {
    id: ROLES_ATTR,
    name: "app_roles",
    description: "Roles for the CRM: group names starting APP_, without the prefix, lower case.",
    scope: "tenant",
    sourceType: "static",
    datatype: "string[]",
    value: "",
    tags: ["sso"],
    function: {
      custom: broken
        ? `user.groups.filter(g, g.displayName.startsWith("APP_")).map(g, g.displayName.substring(4, g.displayName.size()).toLower())`
        : `has(user.groups) ? user.groups.filter(g, g.displayName.startsWith("APP_")).map(g, g.displayName.substring(4, g.displayName.size()).toLower()) : []`,
    },
  };
}

export function defaultAttributeFunctions(): SandboxAttribute[] {
  return [deptAttr(false), rolesAttr(false)];
}

/** The practice user as SCIM, with no groups attribute when the user has none (as Verify omits it). */
export function practiceUser(u: { id: string; userName: string; displayName: string; givenName?: string; familyName?: string; email?: string; department?: string; title?: string; groups: { id: string; displayName: string }[] }) {
  return {
    id: u.id,
    userName: u.userName,
    name: { givenName: u.givenName ?? "", familyName: u.familyName ?? "", formatted: u.displayName },
    emails: u.email ? [{ type: "work", value: u.email }] : [],
    ...(u.groups.length ? { groups: u.groups.map((g) => ({ value: g.id, displayName: g.displayName })) } : {}),
    [ENT]: { department: u.department ?? "" },
    "urn:ietf:params:scim:schemas:extension:ibm:2.0:User": { realm: "cloudIdentityRealm", userCategory: "regular" },
  };
}

/** Run the saved function for a user, as the tenant would at sign-in. */
export function evaluateFor(a: SandboxAttribute, user: unknown) {
  return runAttributeFunction({ expression: a.function.custom, datatype: a.datatype, user, currentValue: a.value });
}
