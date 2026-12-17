/**
 * Lab checks for the attribute-functions path. They re-run the offline engine
 * (201/203 live-tenant conformance) on the saved function for every practice
 * user, so passing means the tenant would compute the right claim for everyone.
 * Over-fixes fail: hard-coding a value, changing the datatype, or adding calls
 * that reach outside the user (hc.*, secrets, other users).
 */
import { callEffects, parseExpression } from "@/lib/attrfn/run";
import type { SandboxState } from "@/lib/server/sandbox/state";
import { NEW_HIRE_ID } from "@/lib/server/sandbox/state";
import { DEPT_ATTR, DEPT_CODES, evaluateFor, practiceUser, ROLES_ATTR } from "@/lib/server/sandbox/attrfn-lab";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

const attr = (s: SandboxState, id: string) => s.attributes.find((a) => a.id === id);
const users = (s: SandboxState) => s.directory.users.map((u) => ({ u, scim: practiceUser(u) }));

const pureOnly = (id: string): Check => (s) => {
  const a = attr(s, id);
  const ast = a ? parseExpression(a.function.custom).ast : undefined;
  if (!ast) return { passed: false, detail: "The function doesn't parse." };
  const bad = callEffects(ast).filter((c) => c.effect !== "pure").map((c) => c.name);
  return bad.length ? { passed: false, detail: `Keep it to the user's own data. Remove: ${[...new Set(bad)].join(", ")}.` } : { passed: true };
};

const saved: Check = (s) => (s.attrFn.saves > 0 ? { passed: true } : { passed: false, detail: "Save the fixed function to the attribute (Save to attribute)." });

/** Expected roles: APP_ groups, prefix removed, lower case. */
const expectedRoles = (groups: { displayName: string }[]) =>
  groups.filter((g) => g.displayName.startsWith("APP_")).map((g) => g.displayName.slice(4).toLowerCase());

export const ATTRFN_LAB_CHECKS: Record<string, Check> = {
  "attrfn-previewed": (s) => (s.attrFn.previews > 0 ? { passed: true } : { passed: false, detail: "Run an expression in the playground (Run on tenant)." }),
  "attrfn-dept-saved": saved,
  "attrfn-dept-codes": (s) => {
    const a = attr(s, DEPT_ATTR);
    if (!a) return { passed: false, detail: "'department_code' is missing." };
    if (a.datatype !== "string") return { passed: false, detail: "Keep the datatype as string: the claim is a single code." };
    for (const { u, scim } of users(s)) {
      const r = evaluateFor(a, scim);
      const want = DEPT_CODES[u.department ?? ""];
      if (!r.ok) return { passed: false, detail: `${u.displayName}: ${r.detail ?? r.errorCode}` };
      if (want && r.value !== want) return { passed: false, detail: `${u.displayName} gets "${String(r.value)}", expected "${want}".` };
    }
    return { passed: true };
  },
  "attrfn-dept-not-hardcoded": (s) => {
    const a = attr(s, DEPT_ATTR);
    const src = a?.function.custom ?? "";
    if (!/department/.test(src)) return { passed: false, detail: "Compute the code from the user's department, not a fixed value." };
    if (Object.values(DEPT_CODES).some((c) => src.includes(`"${c}"`))) return { passed: false, detail: "Don't list codes by hand: a new department would break." };
    return { passed: true };
  },
  "attrfn-dept-pure": pureOnly(DEPT_ATTR),

  "attrfn-roles-saved": saved,
  "attrfn-roles-new-hire": (s) => {
    const a = attr(s, ROLES_ATTR);
    const hire = users(s).find((x) => x.u.id === NEW_HIRE_ID);
    if (!a || !hire) return { passed: false, detail: "Start the lab to load the practice tenant." };
    const r = evaluateFor(a, hire.scim);
    if (!r.ok) return { passed: false, detail: `Sam Okafor (no groups): ${r.detail ?? r.errorCode}` };
    return Array.isArray(r.value) && r.value.length === 0 ? { passed: true } : { passed: false, detail: `Sam should get an empty list, got ${JSON.stringify(r.value)}.` };
  },
  "attrfn-roles-everyone": (s) => {
    const a = attr(s, ROLES_ATTR);
    if (!a) return { passed: false, detail: "'app_roles' is missing." };
    if (a.datatype !== "string[]") return { passed: false, detail: "Keep the datatype as string[]: a user can have several roles." };
    for (const { u, scim } of users(s)) {
      const r = evaluateFor(a, scim);
      if (!r.ok) return { passed: false, detail: `${u.displayName}: ${r.detail ?? r.errorCode}` };
      const want = expectedRoles(u.groups);
      if (JSON.stringify(r.value) !== JSON.stringify(want)) return { passed: false, detail: `${u.displayName} gets ${JSON.stringify(r.value)}, expected ${JSON.stringify(want)}.` };
    }
    return { passed: true };
  },
  "attrfn-roles-pure": pureOnly(ROLES_ATTR),
};
