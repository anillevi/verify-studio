/**
 * Lab checks for the orchestration path. They re-run the real Flow Linter rules on
 * the practice tenant's models, so passing means the linter agrees the fix worked.
 */
import { lintFlow } from "@/lib/flows/engine";
import { parseFlowModel } from "@/lib/flows/parse";
import type { SandboxState } from "@/lib/server/sandbox/state";
import { exportFile } from "@/lib/server/sandbox/flows";
import { LOGIN_REDIRECT, LOGIN_REF, REG_ERROR_PAGE, REG_REF } from "@/lib/server/sandbox/flow-lab";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

const flow = (s: SandboxState, ref: string) => s.flows.find((f) => f.reference === ref);
const ruleIds = (s: SandboxState, ref: string) => {
  const f = flow(s, ref);
  return f ? lintFlow(parseFlowModel(exportFile(f), "sandbox", f.name)).findings.map((x) => x.ruleId) : [];
};
const linted = (ref: string): Check => (s) =>
  s.flowLint.linted.includes(ref) ? { passed: true } : { passed: false, detail: "Open the flow in Flow Linter first." };

export const FLOW_LAB_CHECKS: Record<string, Check> = {
  "flow-reg-linted": linted(REG_REF),
  "flow-login-linted": linted(LOGIN_REF),
  "flow-reg-published": (s) => {
    const f = flow(s, REG_REF);
    if (!f) return { passed: false, detail: "The registration flow is missing." };
    return f.status === "published" ? { passed: true } : { passed: false, detail: "It's still a draft. Fix the blockers and publish." };
  },
  "flow-reg-error-path": (s) => {
    const f = flow(s, REG_REF);
    const gate = f?.tasks.find((t) => t.taskType === "ConditionPoint");
    const page = f?.tasks.find((t) => t.id === REG_ERROR_PAGE);
    const toError = gate?.branches?.some((b) => b.next?.node === REG_ERROR_PAGE);
    if (!toError) return { passed: false, detail: "The 'Not allowed' branch should lead to the existing Error page." };
    return page?.next?.node ? { passed: true } : { passed: false, detail: "The Error page still has no next task." };
  },
  "flow-reg-nothing-deleted": (s) => {
    const f = flow(s, REG_REF);
    const need = ["isv_create_user_reg", "isv_function_domain", REG_ERROR_PAGE];
    const missing = need.filter((id) => !f?.tasks.some((t) => t.id === id));
    return missing.length ? { passed: false, detail: `A task the flow needs was removed: ${missing.join(", ")}.` } : { passed: true };
  },
  "flow-login-no-open-redirect": (s) =>
    ruleIds(s, LOGIN_REF).includes("FLOW-S04")
      ? { passed: false, detail: "The Redirect still sends users wherever the request says." }
      : { passed: true },
  "flow-login-no-inspection": (s) =>
    ruleIds(s, LOGIN_REF).includes("FLOW-S02") ? { passed: false, detail: "Data is still posted to a request-inspection site." } : { passed: true },
  "flow-login-still-routes": (s) => {
    const f = flow(s, LOGIN_REF);
    const r = f?.tasks.find((t) => t.id === LOGIN_REDIRECT);
    const fn = f?.tasks.find((t) => t.taskType === "Function");
    const ok = r && /@context\.loginUrl@/.test(String(r.input?.redirectUrl ?? "")) && /idpMap/.test(String(fn?.input?.inputData ?? ""));
    return ok ? { passed: true } : { passed: false, detail: "Partners must still reach their IdP: redirect to the loginUrl the Function computes." };
  },
  "flow-login-published": (s) =>
    flow(s, LOGIN_REF)?.status === "published" ? { passed: true } : { passed: false, detail: "Publish the reviewed flow." },
};
