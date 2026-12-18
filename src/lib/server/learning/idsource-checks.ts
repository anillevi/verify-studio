/**
 * Lab checks for "Sign-in & identity sources" (Phase 7.2), scenario "idp-public-signup".
 * They read the practice tenant's sources through the same view and review the page uses.
 * Over-fixes fail: disabling GitHub (the developer portal still needs it) or hiding the
 * enterprise provider from users.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { GITHUB_SOURCE_ID, SOURCE_TYPES, ENTRA_SOURCE_ID } from "@/lib/server/sandbox/idsources";
import { toSourceView } from "@/lib/idsources/model";
import { signInView } from "@/lib/idsources/review";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };
const types = new Map(SOURCE_TYPES.map((t) => [Number(t.id), t]));
const views = (s: SandboxState) => s.identitySources.map((x) => toSourceView(x as unknown as Record<string, unknown>, types));
const github = (s: SandboxState) => views(s).find((v) => v.id === GITHUB_SOURCE_ID);

export const IDSOURCE_LAB_CHECKS: Record<string, Check> = {
  "ids-github-kept": (s) => {
    const g = github(s);
    if (!g) return { passed: false, detail: "GitHub is gone. Reload the lab: the developer portal signs in with it." };
    return g.enabled ? { passed: true } : { passed: false, detail: "Keep GitHub enabled: the developer portal still uses it (apps select it individually)." };
  },
  "ids-github-hidden": (s) => {
    const g = github(s);
    const shown = signInView(views(s), "user").options.some((o) => o.id === GITHUB_SOURCE_ID);
    return g && !shown ? { passed: true } : { passed: false, detail: "GitHub is still offered on the sign-in page for every user." };
  },
  "ids-users-keep-sso": (s) => {
    const u = signInView(views(s), "user").options;
    return u.some((o) => o.id === ENTRA_SOURCE_ID)
      ? { passed: true }
      : { passed: false, detail: "Employees lost the Acme Entra ID option. Keep the enterprise provider shown to users." };
  },
  "ids-admin-fallback": (s) => {
    const a = signInView(views(s), "admin").options;
    return a.some((o) => o.category === "localregistry" || o.providerType === "ibmid")
      ? { passed: true }
      : { passed: false, detail: "Admins can only sign in through Acme Entra ID. If that federation breaks, nobody can sign in to fix it. Show Cloud Directory to admins." };
  },
};
