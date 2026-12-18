/**
 * Practice-tenant state: an in-memory model of the slice of an IBM Verify
 * tenant that Verify Studio reads and writes. Each named scenario builds a
 * reproducible state (fixed seed) so lessons and labs behave the same way
 * every time.
 */
import { defaultEventsLab, lostAccessEvents, type SandboxEventsLab } from "@/lib/server/sandbox/events-lab";
import { bypassPrivacy, defaultPrivacy, type SandboxPrivacy } from "@/lib/server/sandbox/privacy";
import { LEAVER_USER_ID, SALESFORCE_APP, defaultLifecycle, leaverLifecycle, provisioningFor, type SandboxLifecycle, type SandboxProvisioning } from "@/lib/server/sandbox/lifecycle";
import { CLOUD_DIRECTORY_ID, defaultSources, githubSource, type SandboxIdentitySource } from "@/lib/server/sandbox/idsources";
import { presetPolicies, workforcePolicy, WORKFORCE_POLICY_ID, type SandboxPolicyRecord } from "@/lib/server/sandbox/policies";
import { INITIAL_DEMO_APPS } from "@/lib/server/demo-crypto";
import { CRM_APP, EXPENSE_APP, PAYROLL_APP } from "@/lib/server/sandbox/lab-apps";
import { seedHotfixProd, seedPromotionProd } from "@/lib/server/sandbox/sync-lab";
import { defaultFlows, loginFlow, regFlow } from "@/lib/server/sandbox/flow-lab";
import { defaultAttributeFunctions, deptAttr, rolesAttr } from "@/lib/server/sandbox/attrfn-lab";
import { FAPI_APP_ID, legacyAdditionalConfig } from "@/lib/server/sandbox/oauth-app";
import { BROKEN_LOGIN, defaultThemeFiles, LOGIN_PAGE, LOW_CONTRAST_CSS, PARTNER_THEME, STYLE_PAGE } from "@/lib/server/sandbox/themes";
export {
  CRM_APP_ID,
  EXPENSE_APP_ID,
  EXPENSE_CORRECT_REDIRECT,
  NAMEID_EMAIL_URN,
  NAMEID_PERSISTENT_URN,
  PAYROLL_APP_ID,
} from "@/lib/server/sandbox/lab-apps";

import {
  createInitialDemoDir,
  type DemoDirectoryStore,
} from "@/lib/server/verify-scim";
import type { VerifyApplicationSummary } from "@/lib/types";

export interface SandboxApp extends VerifyApplicationSummary {
  isPublicClient?: boolean;
  accessTokenExpiry?: number;
  refreshTokenExpiry?: number;
  signAssertion?: boolean;
  signResponse?: boolean;
  /** SAML: documented defaultNameIdFormat URN. */
  nameIdFormat?: string;
  /** SAML: attribute id the subject NameID is taken from (ici_reserved_subjectNameID). */
  subjectNameIdSource?: string;
  /** Who may sign in: birthright (everyone) and/or explicit group/user ids. */
  birthRightAccess?: boolean;
  entitledGroupIds?: string[];
  entitledUserIds?: string[];
  /** True when the learner created the app in this session (used by mission checks). */
  createdByLearner?: boolean;
  /** True once the learner has changed this app with PUT (used by lab checks). */
  updatedByLearner?: boolean;
  /** OIDC: documented providers.oidc.properties.additionalConfig fields (oidcv3, DPoP, PAR…). */
  additionalConfig?: Record<string, unknown>;
  /** Account lifecycle (ProvisioningBean), only on apps that provision (sandbox/lifecycle.ts). */
  provisioning?: SandboxProvisioning;
}

export interface SandboxApiClient {
  id: string;
  clientName: string;
  description?: string;
  enabled: boolean;
  entitlements: string[];
  ipFilters: string[];
  ipFilterOp?: "allow" | "deny";
  created?: string;
  /** Created by the learner in this session (used by mission checks). */
  createdByLearner?: boolean;
}

export type SandboxPolicy = SandboxPolicyRecord;

export interface SandboxTheme {
  id: string;
  name: string;
  description?: string;
  isDefault: boolean;
  lastModified?: string;
}

export interface SandboxActionRecord {
  at: string;
  method: string;
  path: string;
  /** Query string of a read (e.g. a SCIM filter), when there was one. */
  query?: string;
}

export interface SandboxState {
  scenarioId: SandboxScenarioId;
  seed: number;
  loadedAt: string;
  rngCounter: number;
  apps: SandboxApp[];
  apiClients: SandboxApiClient[];
  policies: SandboxPolicy[];
  themes: SandboxTheme[];
  /** Customised theme files per theme (sandbox/themes.ts). */
  themeFiles: Record<string, import("@/lib/server/sandbox/themes").SandboxThemeFiles>;
  /** PUTs of single theme files, for lab checks. */
  themeSaves: { themeId: string; templatePath: string }[];
  directory: DemoDirectoryStore;
  /** Writes the learner made since the scenario was loaded. */
  actions: SandboxActionRecord[];
  /** Recent reads (capped), so missions like "look up a user" can be checked. */
  reads: SandboxActionRecord[];
  /** Token X-Ray labs: the learner's answer per case, and which cases they inspected. */
  xray: { inspected: string[]; diagnoses: Record<string, string> };
  /** MFA Rescue: server-side audit log and vishing-drill answers. */
  helpdesk: { audit: import("@/lib/server/helpdesk-audit").AuditEntry[]; drills: Record<string, string> };
  /** HAR case files: which cases were opened and the diagnosis submitted. The HAR itself never reaches the server. */
  har: { opened: string[]; diagnoses: Record<string, string> };
  /** Posture scan summaries (posture-history.ts). */
  posture: { history: import("@/lib/server/posture-history").PostureHistoryEntry[] };
  /** Verify Sync: promotion audit and snapshot exports (sync/promote.ts). */
  sync: { audit: import("@/lib/server/sync/promote").SyncAuditEntry[]; exports: number };
  /** Flow designer models (flow-lab.ts) and which ones the learner linted in Flow Linter. */
  flows: import("@/lib/server/sandbox/flow-lab").SandboxFlowModel[];
  /** Accounts and certification campaigns (sandbox/lifecycle.ts). */
  lifecycle: SandboxLifecycle;
  /** Data privacy: purposes, rules, policy, consents (sandbox/privacy.ts). */
  privacy: SandboxPrivacy;
  /** Events & Reports lab: extra events, the queries run and the learner's answer (sandbox/events-lab.ts). */
  eventsLab: SandboxEventsLab;
  /** Identity sources (sandbox/idsources.ts). */
  identitySources: SandboxIdentitySource[];
  /** Custom attributes with functions (attribute-function labs). */
  attributes: import("@/lib/server/sandbox/attrfn-lab").SandboxAttribute[];
  attrFn: { saves: number; previews: number };
  flowLint: { linted: string[] };
}

export type SandboxScenarioId =
  | "demo-classic"
  | "healthy"
  | "locked-out-user"
  | "lost-mfa-device"
  | "ropc-enabled-app"
  | "overprivileged-api-client"
  | "missing-entitlement"
  | "broken-redirect-uri"
  | "app-not-entitled"
  | "wrong-nameid"
  | "token-debugging"
  | "directory-audit"
  | "vishing-drill"
  | "passkey-only-user"
  | "har-casebook"
  | "promotion-drift"
  | "prod-hotfix"
  | "flow-publish-blocked"
  | "flow-open-redirect"
  | "attrfn-claim-mapping"
  | "attrfn-missing-values"
  | "theme-contrast"
  | "theme-broken-login"
  | "fapi-payments"
  | "agent-api-client"
  | "policy-rule-order"
  | "idp-public-signup"
  | "leaver-keeps-access"
  | "marketing-consent-bypass"
  | "who-removed-access";

export interface SandboxScenarioInfo {
  id: SandboxScenarioId;
  title: string;
  summary: string;
  /** What is deliberately wrong in this tenant (shown only after the lab, or in Guided mode). */
  injectedProblem?: string;
}

export const SANDBOX_SCENARIOS: SandboxScenarioInfo[] = [
  {
    id: "demo-classic",
    title: "Acme Corp tour",
    summary:
      "The default practice tenant: a few apps, users and groups, with a mix of good and risky settings to explore.",
  },
  {
    id: "healthy",
    title: "Healthy tenant",
    summary: "A clean baseline with no known problems. Use it for build-it-yourself missions.",
  },
  {
    id: "locked-out-user",
    title: "Locked-out user",
    summary: "Helpdesk ticket: Marcus Chen cannot sign in.",
    injectedProblem: "Marcus Chen's account is locked after too many failed TOTP attempts.",
  },
  {
    id: "lost-mfa-device",
    title: "Lost MFA device",
    summary: "Helpdesk ticket: Marcus Chen lost his phone and wants it removed as a sign-in method.",
    injectedProblem: "Marcus still has a TOTP authenticator enrolled on a lost iPhone.",
  },
  {
    id: "ropc-enabled-app",
    title: "Legacy password-grant app",
    summary: "Security review: an old mobile app still uses a risky OAuth grant.",
    injectedProblem:
      "'Legacy Mobile ROPC Client' has the Resource Owner Password Credentials grant enabled.",
  },
  {
    id: "overprivileged-api-client",
    title: "Over-privileged API client",
    summary: "Security review: an automation API client can do far more than it needs.",
    injectedProblem:
      "'CI/CD Super Admin Automation' holds six manage-level entitlements and no IP filter.",
  },
  {
    id: "missing-entitlement",
    title: "Missing API permission (403)",
    summary: "Support ticket: the helpdesk bot can read users but its unlock call returns 403.",
    injectedProblem:
      "'Helpdesk Unlock Bot' holds only readUsers, so PATCH /v2.0/Users/{id} is forbidden.",
  },
  {
    id: "broken-redirect-uri",
    title: "Redirect URI mismatch",
    summary: "Support ticket: after the move to the new domain, sign-in to the Expense Portal fails before the login page.",
    injectedProblem:
      "'Expense Portal' still registers https://expenses.acme-corp.com/callback/ (old trailing slash) instead of https://expenses.acme.com/auth/callback.",
  },
  {
    id: "app-not-entitled",
    title: "User not entitled to an app",
    summary: "Support ticket: Marcus Chen (Sales) signs in fine but the CRM says he isn't allowed to use it.",
    injectedProblem: "'Sales CRM' entitles only the Verify-Admins group, not APP_CRM_USERS.",
  },
  {
    id: "wrong-nameid",
    title: "Wrong SAML NameID",
    summary: "Support ticket: Payroll SaaS says 'user not found' for everyone after SSO, but the SAML login itself succeeds.",
    injectedProblem:
      "'Payroll SaaS' sends a persistent opaque NameID, but the service provider looks users up by email address.",
  },
  {
    id: "token-debugging",
    title: "Token debugging case files",
    summary: "Four broken tokens from real support tickets: replayed nonce, rotated key, server clock skew, missing scope.",
    injectedProblem: "Token X-Ray serves a deliberately broken ID token for each case file.",
  },
  {
    id: "directory-audit",
    title: "Directory audit requests",
    summary: "Security asks three questions about Cloud Directory. Answer each with one SCIM filter.",
  },
  {
    id: "vishing-drill",
    title: "Helpdesk calls: real or vishing?",
    summary: "Three recorded helpdesk calls asking for MFA resets. Decide which to act on, which to refuse, and why.",
  },
  {
    id: "passkey-only-user",
    title: "Lost the only passkey",
    summary: "Elena lost her laptop with her only passkey. Her TOTP app is fine. Remove the right one, with a full audit trail.",
  },
  {
    id: "har-casebook",
    title: "Customer HAR case files",
    summary: "Four support cases, each with the customer's HAR. Read the capture and name the root cause.",
  },
  {
    id: "promotion-drift",
    title: "Promote Dev to Prod",
    summary: "The practice tenant is Prod. A Dev snapshot file has a new app, a client change, and one change that mustn't ship.",
    injectedProblem: "Dev's 'Invoice Viewer' has the ROPC (password) grant turned on.",
  },
  {
    id: "prod-hotfix",
    title: "Prod was changed in the console",
    summary: "Someone hot-fixed Prod by hand. Promoting the Dev file as-is would undo it.",
    injectedProblem: "Prod's 'Invoice Viewer' has a redirect URI that isn't in the Dev file.",
  },
  {
    id: "flow-publish-blocked",
    title: "A flow that won't publish",
    summary: "Someone edited 'Self-service registration' and now the tenant refuses to publish it.",
    injectedProblem: "The decision's 'Not allowed' branch points at a deleted task, and the error page has no next task.",
  },
  {
    id: "flow-open-redirect",
    title: "Partner login: security review",
    summary: "The 'Partner login' draft is ready for review before it goes live.",
    injectedProblem: "The redirect target comes from the request, and a debug call posts the whole context to webhook.site.",
  },
  {
    id: "attrfn-claim-mapping",
    title: "The HR portal gets no department",
    summary: "Users sign in to the HR portal, but its 'dept' claim is always missing.",
    injectedProblem: "'department_code' calls replace(), which Verify's function language doesn't have, so every evaluation fails.",
  },
  {
    id: "attrfn-missing-values",
    title: "CRM roles fail for some users",
    summary: "Some users can't sign in to the CRM: their roles claim can't be computed.",
    injectedProblem: "'app_roles' reads user.groups without has(), so users with no groups fail with 'no such key'.",
  },
  {
    id: "theme-contrast",
    title: "Partner sign-in button is hard to read",
    summary: "Partners say the Sign in button on the Partner Portal theme is hard to see.",
    injectedProblem: "page_style.css sets white text on #7fb3ff (2.1:1). WCAG AA needs 4.5:1.",
  },
  {
    id: "theme-broken-login",
    title: "Sign-in stopped working after a branding change",
    summary: "After a chat widget was added to the login page, users can't sign in and see no error.",
    injectedProblem: "The login page lost @ERROR_MESSAGE@ and IBM's login script, and loads a third-party script.",
  },
  {
    id: "fapi-payments",
    title: "Payments client must meet FAPI 2.0",
    summary: "A new payments app was set up like the old portal app and fails the FAPI 2.0 review.",
    injectedProblem: "Legacy endpoint, implicit and password grants, no PKCE or PAR, bearer tokens, a shared secret and 2-hour tokens.",
  },
  {
    id: "agent-api-client",
    title: "AI agent with an admin's API client",
    summary: "An AI assistant's API client was copied from an admin client and can change the tenant.",
    injectedProblem: "'Support Copilot (MCP)' holds manageUsers, manageAttributes, manageAppAccessAdmin and can read client secrets.",
  },
  {
    id: "policy-rule-order",
    title: "Admins get in without MFA",
    summary: "The 'Workforce apps' access policy lets admins in without MFA and blocks contractors in the office.",
    injectedProblem: "The employees rule sits above the admins rule, and the contractor rule uses MATCH instead of NOMATCH.",
  },
  {
    id: "idp-public-signup",
    title: "Anyone with GitHub can sign up",
    summary: "A GitHub sign-in was added for a developer portal and is now offered to every user, creating accounts on first sign-in.",
    injectedProblem: "GitHub is shown to all users with JIT on and no linking, its secret isn't marked sensitive, and Cloud Directory is hidden from admins.",
  },
  {
    id: "leaver-keeps-access",
    title: "The contractor who left still has a CRM account",
    summary: "David Park's contract ended and he was disabled in Verify, but the Salesforce CRM audit still lists his account, plus one nobody owns.",
    injectedProblem: "Salesforce CRM provisions accounts with deprovisioning off and no adoption rule, and the quarterly review approves everything nobody reviewed.",
  },
  {
    id: "marketing-consent-bypass",
    title: "Marketing emails went to EU users who never opted in",
    summary: "A complaint says the shop emailed an EU customer who never ticked the marketing box. The privacy policy approved it.",
    injectedProblem: "The catch-all rule sits first in the privacy policy, and the EU marketing rule's decision is Allow with the opt-in pre-ticked.",
  },
  {
    id: "who-removed-access",
    title: "Who took away Marcus's CRM access?",
    summary: "Marcus could open Salesforce CRM yesterday; today it says he isn't entitled. Nobody on the team admits to changing anything.",
    injectedProblem: "An API client revoked his entitlement 18 hours ago, hidden among hundreds of token events.",
  },
];

export const DEFAULT_SCENARIO: SandboxScenarioId = "demo-classic";
const DEFAULT_SEED = 20260521;

export function isSandboxScenarioId(v: unknown): v is SandboxScenarioId {
  return SANDBOX_SCENARIOS.some((s) => s.id === v);
}

const PAYMENTS_APP: SandboxApp = {
  id: FAPI_APP_ID,
  name: "Payments API",
  companyName: "Acme Cloud Corp",
  description: "New open-banking payments client. Must meet FAPI 2.0 before go-live.",
  templateId: "1001",
  protocol: "oidc",
  applicationState: true,
  clientId: "5e1f0a11-pay0-4c2d-8a11-paymentsapi01",
  redirectUris: ["https://pay.acme-corp.com/callback"],
  grantTypes: ["authorization_code", "implicit", "password", "refresh_token"],
  requirePkce: false,
  accessTokenExpiry: 7200,
  entitlementType: "default_entitlement_all",
  createdAt: "2026-12-01T10:00:00.000Z",
  additionalConfig: legacyAdditionalConfig(),
};

const LEGACY_ROPC_APP: SandboxApp = {
  id: "app-demo-legacy-ropc",
  name: "Legacy Mobile ROPC Client",
  companyName: "Acme Cloud Corp",
  description: "2019 mobile app that collects the user's password itself.",
  templateId: "1001",
  protocol: "oidc",
  applicationState: true,
  clientId: "c0ffee00-ropc-4b1d-9981-legacymobile",
  redirectUris: ["http://legacy-app.acme.internal/callback"],
  grantTypes: ["password", "authorization_code"],
  requirePkce: false,
  accessTokenExpiry: 14400,
  entitlementType: "default_entitlement_all",
  createdAt: "2019-03-02T10:00:00.000Z",
};

const OVERPRIVILEGED_CLIENT: SandboxApiClient = {
  id: "demo-apic-1",
  clientName: "CI/CD Super Admin Automation",
  description: "Legacy Jenkins pipeline client",
  enabled: true,
  // All ids are in IBM's published entitlement list (createapiclient).
  entitlements: [
    "manageAPIClients",
    "manageUsers",
    "manageAppAccessAdmin",
    "readAppConfigAndClientSecret",
    "manageGroups",
    "manageIdentitySources",
    "readReports",
  ],
  ipFilters: [],
  created: "2024-02-11T09:00:00.000Z",
};

const SCOPED_CI_CLIENT: SandboxApiClient = {
  ...OVERPRIVILEGED_CLIENT,
  clientName: "CI/CD App Deployer",
  description: "Pipeline client limited to application management from the build network",
  entitlements: ["manageAppAccessAdmin"],
  ipFilters: ["10.20.0.0/16"],
};

const SIEM_CLIENT: SandboxApiClient = {
  id: "demo-apic-2",
  clientName: "Splunk SIEM Audit Reader",
  description: "Read-only event ingestion",
  enabled: true,
  entitlements: ["readReports"],
  ipFilters: ["192.0.2.10/32", "192.0.2.11/32"],
  created: "2025-06-01T09:00:00.000Z",
};

export const HELPDESK_BOT_ID = "demo-apic-helpdesk";

const HELPDESK_BOT: SandboxApiClient = {
  id: HELPDESK_BOT_ID,
  clientName: "Helpdesk Unlock Bot",
  description: "ServiceNow integration that looks users up and unlocks accounts",
  enabled: true,
  entitlements: ["readUsers"],
  ipFilters: ["198.51.100.20/32"],
  ipFilterOp: "allow",
  created: "2026-09-14T09:00:00.000Z",
};

export const AGENT_CLIENT_NAME = "Support Copilot (MCP)";

const AGENT_CLIENT: SandboxApiClient = {
  id: "demo-apic-agent",
  clientName: AGENT_CLIENT_NAME,
  description: "AI assistant connected through Verify Studio's MCP server. Copied from the admin automation client.",
  enabled: true,
  entitlements: ["manageUsers", "manageAttributes", "manageAppAccessAdmin", "readAppConfigAndClientSecret", "readReports"],
  ipFilters: [],
  created: "2026-12-10T09:00:00.000Z",
};

function clone<T>(v: T): T {
  return structuredClone(v);
}

function baseState(scenarioId: SandboxScenarioId, seed: number): SandboxState {
  return {
    scenarioId,
    seed,
    loadedAt: new Date().toISOString(),
    rngCounter: 0,
    apps: clone(INITIAL_DEMO_APPS).map((a) => ({
      ...a,
      accessTokenExpiry: 3600,
      signAssertion: true,
      signResponse: false,
    })),
    apiClients: [clone(SCOPED_CI_CLIENT), clone(SIEM_CLIENT)],
    policies: [...presetPolicies(), workforcePolicy(false)],
    themes: [
      { id: "default", name: "default", description: "Default Theme", isDefault: true },
      { id: "theme-partner-portal", name: "Partner Portal", description: "Branding for the partner SSO apps", isDefault: false, lastModified: "2026-12-01T09:30:00Z" },
    ],
    themeFiles: defaultThemeFiles(),
    themeSaves: [],
    identitySources: defaultSources(),
    lifecycle: defaultLifecycle(),
    privacy: defaultPrivacy(),
    eventsLab: defaultEventsLab(),
    directory: createInitialDemoDir(),
    actions: [],
    reads: [],
    xray: { inspected: [], diagnoses: {} },
    helpdesk: { audit: [], drills: {} },
    har: { opened: [], diagnoses: {} },
    posture: { history: [] },
    sync: { audit: [], exports: 0 },
    flows: defaultFlows(),
    flowLint: { linted: [] },
    attributes: defaultAttributeFunctions(),
    attrFn: { saves: 0, previews: 0 },
  };
}

/** A new hire with no groups yet: Verify omits the groups attribute entirely. */
export const NEW_HIRE_ID = "demo-u-sam";
function newHire(s: SandboxState) {
  const base = s.directory.users.find((u) => u.id === "demo-u-priya") ?? s.directory.users[0];
  return {
    ...clone(base),
    id: NEW_HIRE_ID,
    userName: "sam.okafor@acme-corp.com",
    displayName: "Sam Okafor",
    givenName: "Sam",
    familyName: "Okafor",
    email: "sam.okafor@acme-corp.com",
    emails: [{ value: "sam.okafor@acme-corp.com", type: "work", primary: true }],
    title: "Sales Associate (starts Monday)",
    department: "Enterprise Sales",
    locked: false,
    pwdAccountLockedTime: undefined,
    groups: [],
  };
}

function unlockMarcus(s: SandboxState) {
  const m = s.directory.users.find((u) => u.id === "demo-u-marcus");
  if (m) {
    m.locked = false;
    m.pwdAccountLockedTime = undefined;
  }
}

function removeLostPhone(s: SandboxState) {
  s.directory.factorsByUser["demo-u-marcus"] = (
    s.directory.factorsByUser["demo-u-marcus"] ?? []
  ).filter((f) => f.id !== "fac-marcus-totp");
}

export function buildScenario(id: SandboxScenarioId, seed = DEFAULT_SEED): SandboxState {
  const s = baseState(id, seed);
  switch (id) {
    case "demo-classic":
      s.apps.push(clone(LEGACY_ROPC_APP));
      s.apiClients[0] = clone(OVERPRIVILEGED_CLIENT);
      break;
    case "healthy":
      unlockMarcus(s);
      removeLostPhone(s);
      break;
    case "locked-out-user":
      removeLostPhone(s);
      break;
    case "lost-mfa-device":
      unlockMarcus(s);
      break;
    case "ropc-enabled-app":
      unlockMarcus(s);
      removeLostPhone(s);
      s.apps.push(clone(LEGACY_ROPC_APP));
      break;
    case "overprivileged-api-client":
      unlockMarcus(s);
      removeLostPhone(s);
      s.apiClients[0] = clone(OVERPRIVILEGED_CLIENT);
      break;
    case "missing-entitlement":
      s.apiClients.push(clone(HELPDESK_BOT));
      break;
    case "broken-redirect-uri":
      unlockMarcus(s);
      removeLostPhone(s);
      s.apps.unshift(clone(EXPENSE_APP));
      break;
    case "app-not-entitled":
      unlockMarcus(s);
      removeLostPhone(s);
      s.apps.unshift(clone(CRM_APP));
      break;
    case "directory-audit":
    case "vishing-drill":
    case "promotion-drift":
      seedPromotionProd(s);
      break;
    case "prod-hotfix":
      seedHotfixProd(s);
      break;
    case "flow-publish-blocked":
      s.flows = [regFlow(true), loginFlow(false)];
      break;
    case "flow-open-redirect":
      s.flows = [regFlow(false), loginFlow(true)];
      break;
    case "theme-contrast":
      s.themeFiles[PARTNER_THEME].files[STYLE_PAGE] = LOW_CONTRAST_CSS;
      break;
    case "theme-broken-login":
      s.themeFiles.default.files[LOGIN_PAGE] = BROKEN_LOGIN;
      break;
    case "fapi-payments":
      s.apps.push(clone(PAYMENTS_APP));
      break;
    case "agent-api-client":
      s.apiClients.push(clone(AGENT_CLIENT));
      break;
    case "leaver-keeps-access":
      s.apps.push({ ...SALESFORCE_APP, entitledGroupIds: ["grp-sales", "grp-admins"], entitledUserIds: [LEAVER_USER_ID], provisioning: provisioningFor(false) });
      s.lifecycle = leaverLifecycle();
      break;
    case "who-removed-access":
      s.eventsLab = { ...defaultEventsLab(), extra: lostAccessEvents() };
      break;
    case "marketing-consent-bypass":
      s.privacy = bypassPrivacy();
      break;
    case "idp-public-signup":
      s.identitySources.push(githubSource(false));
      for (const x of s.identitySources) if (x.id === CLOUD_DIRECTORY_ID) x.properties = x.properties.map((q) => (q.key === "show_admin_user" ? { ...q, value: "false" } : q));
      break;
    case "policy-rule-order":
      s.policies = s.policies.map((p) => (p.id === WORKFORCE_POLICY_ID ? workforcePolicy(true) : p));
      break;
    case "attrfn-claim-mapping":
      s.attributes = [deptAttr(true), rolesAttr(false)];
      break;
    case "attrfn-missing-values":
      s.attributes = [deptAttr(false), rolesAttr(true)];
      unlockMarcus(s);
      removeLostPhone(s);
      s.directory.users.push(newHire(s));
      break;
    case "har-casebook":
    case "token-debugging":
      unlockMarcus(s);
      removeLostPhone(s);
      break;
    case "passkey-only-user": {
      unlockMarcus(s);
      removeLostPhone(s);
      // Elena's laptop (with her passkey) was stolen; her TOTP app still works.
      const passkey = (s.directory.factorsByUser["demo-u-elena"] ?? []).find((f) => f.id === "fac-elena-fido2");
      if (passkey) passkey.label = "Stolen MacBook Pro — Touch ID passkey";
      break;
    }
    case "wrong-nameid":
      unlockMarcus(s);
      removeLostPhone(s);
      s.apps.unshift(clone(PAYROLL_APP));
      break;
  }
  return s;
}

const globalForSandbox = globalThis as unknown as { __verifyStudioSandbox?: SandboxState };

export function getSandboxState(): SandboxState {
  if (!globalForSandbox.__verifyStudioSandbox) {
    globalForSandbox.__verifyStudioSandbox = buildScenario(DEFAULT_SCENARIO);
  }
  return globalForSandbox.__verifyStudioSandbox;
}

export function loadSandboxScenario(id: SandboxScenarioId, seed?: number): SandboxState {
  globalForSandbox.__verifyStudioSandbox = buildScenario(id, seed);
  return globalForSandbox.__verifyStudioSandbox;
}

/** Deterministic pseudo-random hex (mulberry32), so generated IDs repeat per seed. */
export function nextSandboxHex(s: SandboxState, bytes = 4): string {
  let out = "";
  while (out.length < bytes * 2) {
    s.rngCounter += 1;
    let t = (s.seed + s.rngCounter * 0x6d2b79f5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const n = ((t ^ (t >>> 14)) >>> 0).toString(16).padStart(8, "0");
    out += n;
  }
  return out.slice(0, bytes * 2);
}

export function nextSandboxUuid(s: SandboxState): string {
  const h = nextSandboxHex(s, 16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
