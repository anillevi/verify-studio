/**
 * Lab checks for the modern-auth path. They re-run the FAPI 2.0 checklist on the
 * practice tenant's Payments API app, exactly as the readiness view does. Over-fixes
 * fail: turning the authorization code grant off, or making the client public.
 */
import { appToVerifyRecord } from "@/lib/server/sandbox/applications";
import type { SandboxState } from "@/lib/server/sandbox/state";
import { FAPI_APP_ID } from "@/lib/server/sandbox/oauth-lab";
import { appAuthConfig, fapiChecklist } from "@/lib/oauth/readiness";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

const items = (s: SandboxState) => {
  const app = s.apps.find((a) => a.id === FAPI_APP_ID);
  const cfg = app ? appAuthConfig({ ...(appToVerifyRecord(app) as Record<string, unknown>), id: app.id, name: app.name }) : null;
  return cfg ? fapiChecklist(cfg) : null;
};
const passes = (...ids: string[]): Check => (s) => {
  const list = items(s);
  if (!list) return { passed: false, detail: "The Payments API app is missing." };
  const bad = list.filter((i) => ids.includes(i.id) && i.status !== "pass");
  return bad.length ? { passed: false, detail: bad.map((i) => i.label).join("; ") + "." } : { passed: true };
};

export const OAUTH_LAB_CHECKS: Record<string, Check> = {
  "fapi-grants": passes("no-implicit", "no-ropc"),
  "fapi-code-flow": (s) => {
    const app = s.apps.find((a) => a.id === FAPI_APP_ID);
    if (!app?.grantTypes?.includes("authorization_code")) return { passed: false, detail: "Keep the authorization code grant: users still have to sign in." };
    if (app.isPublicClient) return { passed: false, detail: "FAPI 2.0 needs a confidential client: keep the client credential." };
    return { passed: true };
  },
  "fapi-pkce-par": passes("pkce", "par"),
  "fapi-sender-constrained": passes("bound", "client-auth"),
  "fapi-endpoint": passes("endpoint", "lifetime"),
};
