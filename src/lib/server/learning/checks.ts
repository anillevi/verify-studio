/**
 * Auto-checks for missions and labs. They grade the practice-tenant state on
 * the server, so a learner can't pass by editing client state, and they never
 * touch a live tenant.
 */
import { findLearningItem, isPracticeItem } from "@/lib/learning/content";
import { getSandboxState, HELPDESK_BOT_ID, type SandboxApp, type SandboxState } from "@/lib/server/sandbox/state";
import { clientCanCall, describeEntitlement } from "@/lib/verify-api/entitlements";
import { VERIFY_API } from "@/lib/verify-api/manifest";
import { APP_LAB_CHECKS } from "@/lib/server/learning/app-checks";
import { XRAY_LAB_CHECKS } from "@/lib/server/learning/xray-checks";
import { DIRECTORY_LAB_CHECKS } from "@/lib/server/learning/directory-checks";
import { MFA_LAB_CHECKS } from "@/lib/server/learning/mfa-checks";
import { HAR_LAB_CHECKS } from "@/lib/server/learning/har-checks";
import { POSTURE_LAB_CHECKS } from "@/lib/server/learning/posture-checks";
import { SYNC_LAB_CHECKS } from "@/lib/server/learning/sync-checks";
import { FLOW_LAB_CHECKS } from "@/lib/server/learning/flow-checks";
import { ATTRFN_LAB_CHECKS } from "@/lib/server/learning/attrfn-checks";
import { THEME_LAB_CHECKS } from "@/lib/server/learning/theme-checks";
import { OAUTH_LAB_CHECKS } from "@/lib/server/learning/oauth-checks";
import { MCP_LAB_CHECKS } from "@/lib/server/learning/mcp-checks";
import { POLICY_LAB_CHECKS } from "@/lib/server/learning/policy-checks";
import { IDSOURCE_LAB_CHECKS } from "@/lib/server/learning/idsource-checks";
import { LIFECYCLE_LAB_CHECKS } from "@/lib/server/learning/lifecycle-checks";
import { PRIVACY_LAB_CHECKS } from "@/lib/server/learning/privacy-checks";
import { EVENTS_LAB_CHECKS } from "@/lib/server/learning/events-checks";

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

function bot(s: SandboxState) {
  return s.apiClients.find((c) => c.id === HELPDESK_BOT_ID);
}

function reportingReader(s: SandboxState) {
  return s.apiClients.find((c) => c.createdByLearner && c.clientName.trim().toLowerCase() === "reporting reader");
}

const API_CLIENT_CHECKS: Record<string, CheckFn> = {
  "bot-can-patch-users": (s) => {
    const b = bot(s);
    return b && clientCanCall(VERIFY_API.scimUserPatch, b.entitlements)
      ? { passed: true }
      : { passed: false, detail: `The bot holds: ${b?.entitlements.join(", ") || "(none)"}. None of them allows PATCH /v2.0/Users/{id}.` };
  },
  "bot-can-read-users": (s) => {
    const b = bot(s);
    return { passed: Boolean(b && clientCanCall(VERIFY_API.scimUsers, b.entitlements)), detail: b ? undefined : "The bot was deleted." };
  },
  "bot-no-high-risk": (s) => {
    const risky = (bot(s)?.entitlements ?? []).filter((e) => describeEntitlement(e).highRisk);
    return risky.length
      ? { passed: false, detail: `High-risk entitlement(s) added: ${risky.join(", ")}. A narrower one also fixes the 403.` }
      : { passed: true };
  },
  "lp-client-created": (s) =>
    reportingReader(s) ? { passed: true } : { passed: false, detail: "No API client named 'Reporting Reader' created since the mission started." },
  "lp-client-read-only": (s) => {
    const c = reportingReader(s);
    if (!c) return { passed: false };
    const writes = c.entitlements.filter((e) => describeEntitlement(e).access !== "read");
    return writes.length || !c.entitlements.length
      ? { passed: false, detail: writes.length ? `Write entitlement(s): ${writes.join(", ")}` : "It has no entitlements at all." }
      : { passed: true, detail: c.entitlements.join(", ") };
  },
  "lp-client-ip-pinned": (s) => {
    const c = reportingReader(s);
    return { passed: Boolean(c && c.ipFilters.length && (c.ipFilterOp ?? "allow") === "allow"), detail: c && !c.ipFilters.length ? "No IP allow-list." : undefined };
  },
};
Object.assign(CHECKS, API_CLIENT_CHECKS, APP_LAB_CHECKS, XRAY_LAB_CHECKS, DIRECTORY_LAB_CHECKS, MFA_LAB_CHECKS, HAR_LAB_CHECKS, POSTURE_LAB_CHECKS, SYNC_LAB_CHECKS, FLOW_LAB_CHECKS, ATTRFN_LAB_CHECKS, THEME_LAB_CHECKS, OAUTH_LAB_CHECKS, MCP_LAB_CHECKS, POLICY_LAB_CHECKS, IDSOURCE_LAB_CHECKS, LIFECYCLE_LAB_CHECKS, PRIVACY_LAB_CHECKS, EVENTS_LAB_CHECKS);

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
