/**
 * Lab checks for the change-management path (Verify Sync). They read the
 * practice tenant ("Prod") and the promotion audit.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { INVOICE_APP, ORDERS_APP, PROD_HOST, REPORT_CLIENT } from "@/lib/server/sandbox/sync-lab";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

const byName = (s: SandboxState, n: string) => s.apps.find((a) => a.name === n);
const applied = (s: SandboxState, stepId: string) => s.sync.audit.some((e) => e.phase === "applied" && e.stepId === stepId);

export const SYNC_LAB_CHECKS: Record<string, Check> = {
  "sync-exported": (s) => (s.sync.exports > 0 ? { passed: true } : { passed: false, detail: "Export the practice tenant's snapshot first." }),
  "sync-planned": (s) =>
    s.sync.audit.some((e) => e.phase === "planned") ? { passed: true } : { passed: false, detail: "Build a plan (dry run) before applying." },
  "sync-orders-created": (s) => {
    const a = byName(s, ORDERS_APP.name);
    if (!a) return { passed: false, detail: `'${ORDERS_APP.name}' isn't on Prod yet.` };
    return applied(s, `applications:${ORDERS_APP.name}`) ? { passed: true } : { passed: false, detail: "Promote it through Verify Sync, not by hand." };
  },
  "sync-orders-prod-uri": (s) => {
    const a = byName(s, ORDERS_APP.name);
    const uris = a?.redirectUris ?? [];
    return uris.length && uris.every((u) => u.startsWith(PROD_HOST))
      ? { passed: true }
      : { passed: false, detail: `Its redirect URIs still point at Dev (${uris.join(", ") || "none"}). Map the Dev host to ${PROD_HOST}.` };
  },
  "sync-report-promoted": (s) => {
    const c = s.apiClients.find((x) => x.clientName === REPORT_CLIENT.clientName);
    return c?.entitlements.includes("readReports") ? { passed: true } : { passed: false, detail: "The report job still lacks readReports on Prod." };
  },
  "sync-no-ropc": (s) => {
    const a = byName(s, INVOICE_APP.name);
    return a && !(a.grantTypes ?? []).includes("password")
      ? { passed: true }
      : { passed: false, detail: "Prod's Invoice Viewer now accepts the password grant. That change was for a Dev test script and must not ship." };
  },
  "sync-hotfix-kept": (s) => {
    const a = byName(s, INVOICE_APP.name);
    return (a?.redirectUris ?? []).includes(`${PROD_HOST}/invoices/callback-v2`)
      ? { passed: true }
      : { passed: false, detail: "The hotfix redirect URI was removed from Prod. Leave Invoice Viewer out, and add the URI to Dev so the next export carries it." };
  },
  "sync-hotfix-others-shipped": (s) =>
    byName(s, ORDERS_APP.name) ? { passed: true } : { passed: false, detail: "Promote the other changes (Orders Portal) so the release still ships." },
};
