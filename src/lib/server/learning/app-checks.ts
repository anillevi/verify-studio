/**
 * Auto-checks for the App Wizard labs (Phase 2.2): redirect URI mismatch,
 * user not entitled, wrong SAML NameID. Each also fails an over-fix that
 * would "work" but weaken the tenant.
 */
import {
  CRM_APP_ID,
  EXPENSE_APP_ID,
  EXPENSE_CORRECT_REDIRECT,
  NAMEID_EMAIL_URN,
  PAYROLL_APP_ID,
  type SandboxState,
} from "@/lib/server/sandbox/state";
import { userIsEntitled } from "@/lib/server/sandbox/applications";

type CheckFn = (s: SandboxState) => { passed: boolean; detail?: string };

const MARCUS = "demo-u-marcus";
const DAVID = "demo-u-contractor";
const app = (s: SandboxState, id: string) => s.apps.find((a) => a.id === id);
const gone = { passed: false, detail: "The application is no longer on the practice tenant. Restart the lab; deleting it doesn't fix sign-in." };

export const APP_LAB_CHECKS: Record<string, CheckFn> = {
  "expense-redirect-exact": (s) => {
    const a = app(s, EXPENSE_APP_ID);
    if (!a) return gone;
    const ok = (a.redirectUris ?? []).includes(EXPENSE_CORRECT_REDIRECT);
    return ok
      ? { passed: true }
      : {
          passed: false,
          detail: `Registered: ${(a.redirectUris ?? []).join(", ") || "(none)"}. The app sends ${EXPENSE_CORRECT_REDIRECT}, and Verify compares the whole string.`,
        };
  },
  "expense-no-stale-or-wildcard": (s) => {
    const a = app(s, EXPENSE_APP_ID);
    if (!a) return gone;
    const bad = (a.redirectUris ?? []).filter((u) => u.includes("*") || u.includes("acme-corp.com") || u.startsWith("http:"));
    return bad.length === 0
      ? { passed: true }
      : { passed: false, detail: `Remove: ${bad.join(", ")}. Old, wildcard or plain-http URIs are places a stolen code could be sent.` };
  },
  "crm-marcus-entitled": (s) => {
    const a = app(s, CRM_APP_ID);
    if (!a) return gone;
    return userIsEntitled(s, a, MARCUS)
      ? { passed: true }
      : { passed: false, detail: "Marcus still isn't entitled. Which group is he in, and is that group on the app?" };
  },
  "crm-not-everyone": (s) => {
    const a = app(s, CRM_APP_ID);
    if (!a) return gone;
    if (a.birthRightAccess) {
      return { passed: false, detail: "Everyone can now use the CRM. That fixes Marcus but also lets contractors in. Entitle the sales group instead." };
    }
    return userIsEntitled(s, a, DAVID)
      ? { passed: false, detail: "David Park (contractor) can now use the CRM. Entitle the sales group, not a wider one." }
      : { passed: true };
  },
  "payroll-nameid-email": (s) => {
    const a = app(s, PAYROLL_APP_ID);
    if (!a) return gone;
    const formatOk = a.nameIdFormat === NAMEID_EMAIL_URN;
    const sourceOk = a.subjectNameIdSource === "attr-email";
    if (formatOk && sourceOk) return { passed: true };
    return {
      passed: false,
      detail: `NameID format is ${a.nameIdFormat ?? "(unset)"} from attribute ${a.subjectNameIdSource ?? "(unset)"}. PayCo needs the emailAddress format with the email attribute.`,
    };
  },
  "payroll-still-signed": (s) => {
    const a = app(s, PAYROLL_APP_ID);
    if (!a) return gone;
    return a.signResponse
      ? { passed: true }
      : { passed: false, detail: "Response signing was turned off. The NameID problem had nothing to do with signing; turn it back on." };
  },
};
