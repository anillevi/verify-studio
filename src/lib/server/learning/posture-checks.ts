/**
 * Lab checks for the NHI hygiene path. They re-run the real posture rules on
 * the sandbox, so passing the lab means the auditor agrees the fix worked.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { runPosture } from "@/lib/posture/engine";
import { toPostureApiClient } from "@/lib/server/posture-collect";
import { apiClientToVerifyRecord } from "@/lib/server/sandbox/api-clients";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

const CI_NAME = "CI/CD Super Admin Automation";
const ci = (s: SandboxState) => s.apiClients.find((c) => c.clientName === CI_NAME);

function rulesFor(s: SandboxState, clientId: string): string[] {
  const apiClients = s.apiClients.map((c, i) => toPostureApiClient(apiClientToVerifyRecord(c), i));
  const r = runPosture({
    tenantLabel: "Sandbox",
    tenantUrl: "https://demo.verify.ibm.com",
    isDemo: true,
    apps: [],
    appsAccessible: false,
    apiClients,
    apiClientsAccessible: true,
    policies: { accessible: false, total: 0, custom: 0 },
    events: { accessible: false, total: 0, failures: 0 },
  });
  return r.findings.filter((f) => f.resourceId === clientId).map((f) => f.ruleId);
}

export const POSTURE_LAB_CHECKS: Record<string, Check> = {
  "nhi-ci-no-takeover": (s) => {
    const c = ci(s);
    if (!c) return { passed: false, detail: `The "${CI_NAME}" client is gone. Reload the lab: deleting it would break the pipeline.` };
    return rulesFor(s, c.id).includes("NHI-001")
      ? { passed: false, detail: "It still holds an entitlement that can take over the tenant (NHI-001)." }
      : { passed: true };
  },
  "nhi-ci-no-secrets": (s) => {
    const c = ci(s);
    return c && !rulesFor(s, c.id).includes("NHI-003") ? { passed: true } : { passed: false, detail: "It can still read other clients' secrets (NHI-003)." };
  },
  "nhi-ci-ip-pinned": (s) => {
    const c = ci(s);
    return c && !rulesFor(s, c.id).includes("NHI-002")
      ? { passed: true }
      : { passed: false, detail: "Add an IP allow list (for example the build network 10.20.0.0/16)." };
  },
  "nhi-ci-still-deploys": (s) => {
    const c = ci(s);
    if (!c?.enabled) return { passed: false, detail: "The client must stay enabled: the pipeline still needs it." };
    return c.entitlements.includes("manageAppAccessAdmin")
      ? { passed: true }
      : { passed: false, detail: "The pipeline deploys applications, so it still needs manageAppAccessAdmin." };
  },
  "posture-rescanned-after-fix": (s) => {
    const h = s.posture.history;
    for (let i = 1; i < h.length; i++) {
      const before = Object.keys(h[i - 1].findings).some((k) => k.startsWith("NHI-001:"));
      const after = Object.keys(h[i].findings).some((k) => k.startsWith("NHI-001:"));
      if (before && !after) return { passed: true };
    }
    return { passed: false, detail: "Scan once before the fix and once after: the trend should show NHI-001 fixed." };
  },
};
