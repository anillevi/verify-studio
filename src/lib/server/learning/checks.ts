/**
 * Auto-checks for missions and labs. They grade the practice-tenant state on
 * the server, so a learner can't pass by editing client state, and they never
 * touch a live tenant.
 */
import { findLearningItem, isPracticeItem } from "@/lib/learning/content";
import { getSandboxState, type SandboxApp, type SandboxState } from "@/lib/server/sandbox/state";

export interface CheckResult {
  id: string;
  label: string;
  passed: boolean;
  detail?: string;
}

export interface CheckRunResult {
  itemId: string;
  scenarioId: string;
  /** False when the practice tenant isn't on the scenario this item needs. */
  scenarioMatches: boolean;
  passed: boolean;
  results: CheckResult[];
}

const MARCUS = "demo-u-marcus";

function learnerOidcApps(s: SandboxState): SandboxApp[] {
  return s.apps.filter((a) => a.createdByLearner && a.protocol === "oidc");
}

/** The learner's best attempt: the newest app that passes the most checks. */
function bestLearnerApp(s: SandboxState): SandboxApp | undefined {
  const score = (a: SandboxApp) =>
    Number(a.grantTypes?.includes("authorization_code")) +
    Number(Boolean(a.requirePkce)) +
    Number(redirectOk(a)) +
    Number(!hasRiskyGrant(a));
  return learnerOidcApps(s).sort((x, y) => score(y) - score(x))[0];
}

function redirectOk(a: SandboxApp): boolean {
  const uris = a.redirectUris ?? [];
  return (
    uris.length > 0 &&
    uris.every((u) => {
      try {
        const url = new URL(u);
        const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
        return (url.protocol === "https:" || (url.protocol === "http:" && local)) && !u.includes("*");
      } catch {
        return false;
      }
    })
  );
}

function hasRiskyGrant(a: SandboxApp): boolean {
  return Boolean(a.grantTypes?.some((g) => g === "password" || g === "implicit"));
}

type CheckFn = (s: SandboxState) => { passed: boolean; detail?: string };

const CHECKS: Record<string, CheckFn> = {
  "app-created": (s) => {
    const n = learnerOidcApps(s).length;
    return n > 0
      ? { passed: true, detail: `Found ${n} OIDC app(s) you created.` }
      : { passed: false, detail: "No OIDC application created since the mission started." };
  },
  "app-auth-code": (s) => {
    const a = bestLearnerApp(s);
    return { passed: Boolean(a?.grantTypes?.includes("authorization_code")), detail: a ? `Grants: ${a.grantTypes?.join(", ")}` : undefined };
  },
  "app-pkce": (s) => {
    const a = bestLearnerApp(s);
    return { passed: Boolean(a?.requirePkce), detail: a && !a.requirePkce ? `'${a.name}' does not require PKCE.` : undefined };
  },
  "app-redirect": (s) => {
    const a = bestLearnerApp(s);
    return {
      passed: Boolean(a && redirectOk(a)),
      detail: a ? `Redirect URIs: ${(a.redirectUris ?? []).join(", ") || "(none)"}` : undefined,
    };
  },
  "app-no-ropc": (s) => {
    const a = bestLearnerApp(s);
    return { passed: Boolean(a && !hasRiskyGrant(a)) };
  },
  "viewed-directory": (s) => {
    const viewed = s.reads.some((r) => /^\/v2\.0\/Users\/[^/]+$/.test(r.path));
    return viewed
      ? { passed: true }
      : { passed: false, detail: "Open a user's profile in the Directory first." };
  },
  "marcus-unlocked": (s) => {
    const m = s.directory.users.find((u) => u.id === MARCUS);
    return { passed: Boolean(m && !m.locked && m.active), detail: m?.locked ? "Marcus is still locked." : undefined };
  },
  "marcus-factors-kept": (s) => {
    const n = (s.directory.factorsByUser[MARCUS] ?? []).length;
    return n >= 2
      ? { passed: true }
      : { passed: false, detail: `Marcus now has ${n} authenticator(s). Removing them wasn't needed for a lockout.` };
  },
  "lost-totp-removed": (s) => {
    const still = (s.directory.factorsByUser[MARCUS] ?? []).some((f) => f.id === "fac-marcus-totp");
    return { passed: !still, detail: still ? "The 'Lost iPhone 15 Pro (TOTP)' enrolment is still there." : undefined };
  },
  "backup-factors-kept": (s) => {
    const ids = new Set((s.directory.factorsByUser[MARCUS] ?? []).map((f) => f.id));
    const kept = ids.has("fac-marcus-sms") && ids.has("fac-marcus-email");
    return { passed: kept, detail: kept ? undefined : "A backup factor was removed too — Marcus may now be unable to sign in." };
  },
  "no-ropc-apps": (s) => {
    const bad = s.apps.filter((a) => a.grantTypes?.includes("password"));
    return bad.length === 0
      ? { passed: true }
      : { passed: false, detail: `Still using the password grant: ${bad.map((a) => a.name).join(", ")}` };
  },
};

export function knownCheckIds(): string[] {
  return Object.keys(CHECKS);
}

export function runChecks(itemId: string, state: SandboxState = getSandboxState()): CheckRunResult | null {
  const found = findLearningItem(itemId);
  if (!found || !isPracticeItem(found.item)) return null;
  const item = found.item;
  const scenarioMatches = state.scenarioId === item.scenario;
  const results: CheckResult[] = item.checks.map((c) => {
    const fn = CHECKS[c.id];
    if (!fn) return { id: c.id, label: c.label, passed: false, detail: "Unknown check" };
    const r = scenarioMatches
      ? fn(state)
      : { passed: false, detail: `Start the ${item.kind} to load the '${item.scenario}' practice tenant first.` };
    return { id: c.id, label: c.label, ...r };
  });
  return {
    itemId,
    scenarioId: state.scenarioId,
    scenarioMatches,
    passed: scenarioMatches && results.every((r) => r.passed),
    results,
  };
}
