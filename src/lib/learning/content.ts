/**
 * Learning content: role-based paths made of missions (build something),
 * labs (diagnose and fix a broken practice tenant) and quizzes.
 *
 * This file is pure data, importable from client and server. The auto-checks
 * that grade missions and labs live in src/lib/server/learning/checks.ts and
 * run against the practice-tenant state on the server.
 */
import type { SandboxScenarioId } from "@/lib/server/sandbox/state";

export type LearningItemKind = "mission" | "lab" | "quiz";

export interface LearningSource {
  label: string;
  url: string;
}

export interface LearningStep {
  /** Imperative instruction shown to the learner. */
  text: string;
  /** Studio route that does this step. */
  href?: string;
}

export interface LearningHints {
  nudge: string;
  pointer: string;
  solution: string;
}

export interface CheckDefinition {
  id: string;
  label: string;
}

interface LearningItemBase {
  id: string;
  kind: LearningItemKind;
  title: string;
  minutes: number;
  /** Why an admin needs this, in one or two sentences. */
  why: string;
  sources: LearningSource[];
}

export interface MissionOrLab extends LearningItemBase {
  kind: "mission" | "lab";
  /** Scenario loaded into the practice tenant when the item starts. */
  scenario: SandboxScenarioId;
  /** For labs: the ticket the learner receives. */
  ticket?: string;
  steps: LearningStep[];
  checks: CheckDefinition[];
  hints: LearningHints;
  /** Where the same task lives in the real Admin Console. */
  adminConsolePath: string;
  /** What to remember. */
  takeaway: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: { id: string; text: string }[];
  correct: string;
  explanation: string;
  /** Concept id (src/lib/concepts.ts) reviewed when this question is missed. */
  conceptId?: string;
}

export interface Quiz extends LearningItemBase {
  kind: "quiz";
  questions: QuizQuestion[];
  passMark: number;
}

export type LearningItem = MissionOrLab | Quiz;

export interface LearningPath {
  id: string;
  title: string;
  audience: string;
  summary: string;
  status: "available" | "planned";
  items: LearningItem[];
}

const DOCS = "https://docs.verify.ibm.com/verify";
const SAAS_DOCS = "https://www.ibm.com/docs/en/security-verify";

export const ADMIN_101: LearningPath = {
  id: "admin-101",
  title: "Verify Admin 101",
  audience: "New IBM Verify administrators",
  summary:
    "Onboard your first application, then work three real helpdesk and security tickets end to end, all on the practice tenant.",
  status: "available",
  items: [
    {
      id: "m-first-oidc-app",
      kind: "mission",
      title: "Onboard your first OIDC app (with PKCE)",
      minutes: 10,
      scenario: "healthy",
      why: "Almost every Verify rollout starts with connecting an application. Doing it safely — a public client with PKCE and an exact redirect URI — prevents the most common SSO incidents.",
      steps: [
        { text: "Open the App Wizard and pick the React SPA or Next.js preset.", href: "/wizard" },
        { text: "Keep the protocol as OpenID Connect and the grant as Authorization Code." },
        { text: "Make sure 'Require PKCE' is on. Public browser apps must not hold a client secret." },
        { text: "Enter at least one exact redirect URI (no wildcards, no trailing slash surprises)." },
        { text: "Create the application, then come back here and run the check." },
      ],
      checks: [
        { id: "app-created", label: "A new OIDC application exists on the practice tenant" },
        { id: "app-auth-code", label: "It uses the Authorization Code grant" },
        { id: "app-pkce", label: "PKCE is required" },
        { id: "app-redirect", label: "It has at least one exact https or localhost redirect URI" },
        { id: "app-no-ropc", label: "The password (ROPC) and implicit grants are off" },
      ],
      hints: {
        nudge: "The wizard has a preset for browser apps that sets the right defaults.",
        pointer: "In the wizard choose 'React SPA', keep PKCE on, and add http://localhost:5173/callback as the redirect URI.",
        solution:
          "App Wizard → preset 'React SPA (Vite)' → Protocol OIDC → Grant 'Authorization Code' → Require PKCE ✓ → Redirect URI http://localhost:5173/callback → Create application.",
      },
      adminConsolePath: "Applications → Add application → Custom Application → Sign-on: OpenID Connect 1.0",
      takeaway:
        "Public clients (SPAs, mobile) use Authorization Code + PKCE and never get a secret. Redirect URIs are matched exactly.",
      sources: [
        { label: "Verify API: Application access", url: `${DOCS}/reference/application-access` },
        { label: "RFC 7636: PKCE", url: "https://www.rfc-editor.org/rfc/rfc7636" },
      ],
    },
    {
      id: "m-explore-directory",
      kind: "mission",
      title: "Find a user and read their sign-in story",
      minutes: 5,
      scenario: "healthy",
      why: "Most helpdesk tickets start with 'who is this user and what happened when they signed in?'. The directory view joins the profile, groups, sessions and recent events.",
      steps: [
        { text: "Open the Directory and search for 'priya'.", href: "/directory" },
        { text: "Open Priya Nair's profile. Note her groups and enrolled authenticators." },
        { text: "Open the Auth activity tab and read the most recent event." },
        { text: "Come back and run the check." },
      ],
      checks: [{ id: "viewed-directory", label: "You looked up a user in the practice directory" }],
      hints: {
        nudge: "Search works on user name, email and department.",
        pointer: "Directory → search 'priya' → click the row.",
        solution: "Directory → type 'priya' → open 'Priya Nair' → Auth activity tab.",
      },
      adminConsolePath: "Directory → Users & groups → select a user",
      takeaway:
        "A user's profile, groups, OAuth grants and authenticators are separate APIs; Studio joins them so you can read the whole story at once.",
      sources: [{ label: "Verify docs: Users (SCIM 2.0)", url: `${DOCS}/reference/getusers` }],
    },
    {
      id: "lab-locked-out",
      kind: "lab",
      title: "Lab: a user is locked out",
      minutes: 7,
      scenario: "locked-out-user",
      ticket:
        "INC-1042 · Marcus Chen (Sales) says: \"I typed my code wrong a few times and now it won't let me in at all.\" He confirmed his identity on a video call.",
      why: "Lockouts are the most common helpdesk ticket. Unlocking is safe only after identity is confirmed, and you should check the event log for the cause first.",
      steps: [
        { text: "Find Marcus in MFA Rescue or the Directory and confirm what the event log says.", href: "/mfa-rescue" },
        { text: "Decide on the smallest fix that resolves the ticket." },
        { text: "Apply it, then run the check." },
      ],
      checks: [
        { id: "marcus-unlocked", label: "Marcus's account is unlocked" },
        { id: "marcus-factors-kept", label: "His authenticators were left alone (not needed for this ticket)" },
      ],
      hints: {
        nudge: "Look for the CSIAQ0153E event. What does it say happened to the account?",
        pointer: "MFA Rescue has an 'Unlock account' action. Deleting authenticators isn't needed here.",
        solution: "MFA Rescue → search 'marcus' → select Marcus Chen → Unlock account.",
      },
      adminConsolePath: "Directory → Users & groups → Marcus Chen → Unlock",
      takeaway:
        "Fix the smallest thing that resolves the ticket. A lockout needs an unlock, not a reset of the user's MFA.",
      sources: [
        { label: "Verify docs: Patch a user (SCIM)", url: `${DOCS}/reference/patchuser` },
        { label: "IBM Verify docs: Password policies", url: `${SAAS_DOCS}?topic=settings-password-policies` },
      ],
    },
    {
      id: "lab-lost-device",
      kind: "lab",
      title: "Lab: lost MFA device",
      minutes: 7,
      scenario: "lost-mfa-device",
      ticket:
        "INC-1043 · Marcus Chen reports his iPhone was stolen last night. He still has his SMS backup. Remove the lost phone as a sign-in method.",
      why: "A stolen authenticator is a security event, not just an inconvenience. Remove exactly the compromised factor and keep the user's other methods.",
      steps: [
        { text: "Open MFA Rescue and look up Marcus Chen.", href: "/mfa-rescue" },
        { text: "Identify the authenticator tied to the lost phone." },
        { text: "Remove only that one, then run the check." },
      ],
      checks: [
        { id: "lost-totp-removed", label: "The authenticator on the lost iPhone is gone" },
        { id: "backup-factors-kept", label: "His SMS and email backups are still enrolled" },
      ],
      hints: {
        nudge: "Each enrolment has a label. Which one mentions the iPhone?",
        pointer: "The TOTP factor labelled 'Lost iPhone 15 Pro' is the one to delete.",
        solution: "MFA Rescue → Marcus Chen → 'Lost iPhone 15 Pro (TOTP)' → Delete.",
      },
      adminConsolePath: "Directory → Users & groups → Marcus Chen → Authentication factors",
      takeaway:
        "Delete only the compromised enrolment. Removing every factor would push the user to re-enrol with nothing protecting the account in between.",
      sources: [{ label: "Verify API: Authentication factors 2.0", url: `${DOCS}/reference/authentication-factors-20` }],
    },
    {
      id: "lab-ropc-app",
      kind: "lab",
      title: "Lab: a legacy app uses the password grant",
      minutes: 8,
      scenario: "ropc-enabled-app",
      ticket:
        "SEC-311 · The posture review flagged an application that collects users' passwords directly. Find it and take it out of service.",
      why: "The Resource Owner Password Credentials (ROPC) grant lets an app see the user's password and bypasses MFA and phishing protection. OAuth 2.0 Security BCP says it must not be used.",
      steps: [
        { text: "Run the Posture Auditor and find the critical app finding.", href: "/posture" },
        { text: "Confirm which application is affected." },
        {
          text: "Remove that application from the practice tenant (in production you'd first agree a migration plan with the app owner).",
          href: "/",
        },
        { text: "Run the check." },
      ],
      checks: [{ id: "no-ropc-apps", label: "No application on the practice tenant has the password grant" }],
      hints: {
        nudge: "The posture report marks it critical and names the grant.",
        pointer: "Look for 'Legacy Mobile ROPC Client' in the app list on the hub page.",
        solution: "Hub → Applications → 'Legacy Mobile ROPC Client' → Delete. (Read-only Safe Mode never applies to the practice tenant.)",
      },
      adminConsolePath: "Applications → select app → Sign-on → Grant types",
      takeaway:
        "ROPC exposes passwords to the app and can't do MFA. Migrate such apps to Authorization Code + PKCE.",
      sources: [
        { label: "RFC 9700: OAuth 2.0 Security Best Current Practice §2.4", url: "https://www.rfc-editor.org/rfc/rfc9700#section-2.4" },
      ],
    },
    {
      id: "quiz-admin-101",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice locks in what you just did.",
      passMark: 4,
      sources: [{ label: "RFC 9700: OAuth 2.0 Security BCP", url: "https://www.rfc-editor.org/rfc/rfc9700" }],
      questions: [
        {
          id: "q-spa-secret",
          prompt: "A React single-page app needs to sign users in. What's the right client setup?",
          options: [
            { id: "a", text: "Confidential client with the secret in an environment variable" },
            { id: "b", text: "Public client, Authorization Code with PKCE, no secret" },
            { id: "c", text: "Implicit grant, because there is no backend" },
            { id: "d", text: "Password (ROPC) grant with the app's own login form" },
          ],
          correct: "b",
          explanation:
            "Anything shipped to a browser can be read, so a SPA can't keep a secret. PKCE protects the code exchange instead. Implicit and ROPC are deprecated by the OAuth security BCP.",
          conceptId: "pkce",
        },
        {
          id: "q-redirect",
          prompt: "Sign-in fails with CSIAQ0155E for http://localhost:5173/auth/callback/ but the app registers http://localhost:5173/auth/callback. Why?",
          options: [
            { id: "a", text: "Redirect URIs are matched exactly, and the trailing slash makes them different" },
            { id: "b", text: "localhost is never allowed as a redirect URI" },
            { id: "c", text: "The app is missing the openid scope" },
            { id: "d", text: "PKCE was not sent" },
          ],
          correct: "a",
          explanation:
            "Verify compares redirect URIs exactly to stop open-redirect attacks. A trailing slash, different port or different scheme is a different URI.",
          conceptId: "redirect_uri",
        },
        {
          id: "q-lockout",
          prompt: "A verified user is locked out after failed TOTP attempts. What's the smallest correct fix?",
          options: [
            { id: "a", text: "Delete all of the user's authenticators" },
            { id: "b", text: "Unlock the account and leave the authenticators alone" },
            { id: "c", text: "Disable MFA for the user's group" },
            { id: "d", text: "Delete and re-create the user" },
          ],
          correct: "b",
          explanation:
            "The account is locked, not compromised. Unlocking resolves the ticket; deleting factors or relaxing policy creates new risk.",
          conceptId: "mfa_assurance_levels",
        },
        {
          id: "q-stolen",
          prompt: "A user's phone with the Verify app was stolen, and they still have an SMS backup. What do you remove?",
          options: [
            { id: "a", text: "Only the enrolment tied to the stolen phone" },
            { id: "b", text: "Every authenticator, so they start fresh" },
            { id: "c", text: "Nothing; ask them to change their password" },
            { id: "d", text: "The SMS backup, because SMS is weak" },
          ],
          correct: "a",
          explanation:
            "Remove the compromised factor and keep the user's remaining methods so the account is never left without MFA.",
          conceptId: "mfa_assurance_levels",
        },
        {
          id: "q-safe-mode",
          prompt: "In Verify Studio, what stops an accidental delete on a production tenant?",
          options: [
            { id: "a", text: "A header the browser sends with each request" },
            { id: "b", text: "Server-side Safe Mode: live tenants are read-only until unlocked with a reason, for a limited time" },
            { id: "c", text: "Nothing; Studio relies on IBM Verify to refuse it" },
            { id: "d", text: "The practice tenant intercepts all production calls" },
          ],
          correct: "b",
          explanation:
            "Safe Mode is enforced on the Studio server for every write. Unlocks need a reason, expire, and are cleared when Studio restarts.",
        },
      ],
    },
  ],
};

export const GOVERNANCE_101: LearningPath = {
  id: "governance-security",
  title: "API clients & least privilege",
  audience: "Admins who create or review API clients",
  summary:
    "Every tool and script that calls the Verify API is an API client with entitlements. Learn to read a 403, grant only what a task needs, and pin callers to known IPs.",
  status: "available",
  items: [
    {
      id: "lab-missing-entitlement",
      kind: "lab",
      title: "Lab: 403 — which permission is missing?",
      minutes: 6,
      scenario: "missing-entitlement",
      ticket:
        "INC-2207 · ServiceNow's 'Helpdesk Unlock Bot' finds users fine, but every unlock fails with HTTP 403. Fix the bot without giving it more than it needs.",
      why: "A 403 from the Verify API almost always means the API client lacks an entitlement for that endpoint. Each endpoint's doc page lists the entitlements that allow it; any one of them is enough.",
      steps: [
        { text: "Open the hub's API clients panel and use 'Why 403?' with the bot and the 'Look up and unlock users' task.", href: "/" },
        { text: "Note which call fails and which entitlements would allow it." },
        { text: "Edit the bot's entitlements: add the narrowest one that works, and don't remove what it already uses." },
        { text: "Run the check." },
      ],
      checks: [
        { id: "bot-can-patch-users", label: "The bot can now call PATCH /v2.0/Users/{id}" },
        { id: "bot-can-read-users", label: "It can still look users up (GET /v2.0/Users)" },
        { id: "bot-no-high-risk", label: "No high-risk entitlement was added (e.g. manageUsers, manageAPIClients)" },
      ],
      hints: {
        nudge: "Reading users and changing users are different permissions. Which call is the bot failing on?",
        pointer: "PATCH /v2.0/Users/{id} accepts any one of six entitlements. Two are scoped narrower than 'Manage all users'.",
        solution:
          "API clients → Helpdesk Unlock Bot → Edit entitlements → add updateAnyUser (or manageUserStandardGroups) and keep readUsers → Save.",
      },
      adminConsolePath: "Security → API access → select the client → Edit → Entitlements",
      takeaway:
        "Read the endpoint's doc page for its entitlement list, then pick the narrowest. 'Manage all users' would also fix the 403, but a leaked bot secret could then create or delete anyone.",
      sources: [
        { label: "Verify API: Patch user (lists the entitlements)", url: `${DOCS}/reference/patchuser` },
        { label: "Verify API: Update API client", url: `${DOCS}/reference/updateapiclient` },
      ],
    },
    {
      id: "m-least-privilege-client",
      kind: "mission",
      title: "Create a least-privilege API client",
      minutes: 6,
      scenario: "healthy",
      why: "A new integration is the cheapest moment to get permissions right. Removing rights later breaks things; adding them later is easy.",
      steps: [
        { text: "Open the hub's API clients panel → Least-privilege builder.", href: "/" },
        { text: "Name it 'Reporting Reader' and tick only 'Browse users and groups (read-only)'." },
        { text: "Add an IP allow-list for the reporting server, e.g. 203.0.113.0/24." },
        { text: "Create it, then run the check." },
      ],
      checks: [
        { id: "lp-client-created", label: "You created an API client named 'Reporting Reader'" },
        { id: "lp-client-read-only", label: "It holds only read entitlements" },
        { id: "lp-client-ip-pinned", label: "It has an IP allow-list" },
      ],
      hints: {
        nudge: "The builder works out the entitlements from the task. Your job is to pick the right task and add the IPs.",
        pointer: "Only 'Browse users and groups (read-only)' should be ticked. Fill the IP box before creating.",
        solution: "Builder → name 'Reporting Reader' → tick the read-only directory task → IPs 203.0.113.0/24 → Create API client.",
      },
      adminConsolePath: "Security → API access → Add API client",
      takeaway:
        "Start from the task, not from a list of checkboxes. Read-only rights plus an IP allow-list mean a leaked secret can't change your tenant or be used from elsewhere.",
      sources: [{ label: "Verify API: Create API client (request schema)", url: `${DOCS}/reference/createapiclient` }],
    },
    {
      id: "quiz-api-clients",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 3,
      why: "Retrieval practice locks in what you just did.",
      passMark: 3,
      sources: [{ label: "Verify API: Get API clients", url: `${DOCS}/reference/getapiclients` }],
      questions: [
        {
          id: "q-403",
          prompt: "Your script gets HTTP 403 from GET /v1.0/apiclients but its token request succeeded. What's the most likely cause?",
          options: [
            { id: "a", text: "The client secret is wrong" },
            { id: "b", text: "The API client lacks readAPIClients (or manageAPIClients)" },
            { id: "c", text: "The tenant URL is wrong" },
            { id: "d", text: "The access token has expired" },
          ],
          correct: "b",
          explanation:
            "A wrong secret fails at the token endpoint, and an expired token returns 401. A valid token that isn't allowed this endpoint gets 403: an entitlement is missing.",
          conceptId: "api_client_entitlements",
        },
        {
          id: "q-anyof",
          prompt: "An endpoint's doc page says 'readUsers, or manageUsers, or …'. How many of these does a client need?",
          options: [
            { id: "a", text: "Any one of them" },
            { id: "b", text: "All of them" },
            { id: "c", text: "At least two, one read and one manage" },
            { id: "d", text: "Only the first one listed works" },
          ],
          correct: "a",
          explanation: "The docs list alternatives. Holding any one is enough, so choose the narrowest.",
          conceptId: "api_client_entitlements",
        },
        {
          id: "q-ip",
          prompt: "What does an IP allow-list on an API client protect against?",
          options: [
            { id: "a", text: "A leaked client secret being used from an attacker's machine" },
            { id: "b", text: "Users signing in from unknown countries" },
            { id: "c", text: "Cross-site scripting in the admin console" },
            { id: "d", text: "The client being given too many entitlements" },
          ],
          correct: "a",
          explanation:
            "IP filters apply to the API client's own calls. With an allow-list, a stolen secret only works from the listed addresses.",
          conceptId: "api_client_ip_filter",
        },
        {
          id: "q-blast",
          prompt: "Why should one automation client not hold both manageAPIClients and manageUsers?",
          options: [
            { id: "a", text: "Verify rejects that combination" },
            { id: "b", text: "A leaked secret could mint new admin clients and take over users — tenant-wide control" },
            { id: "c", text: "It makes tokens expire faster" },
            { id: "d", text: "It disables IP filtering" },
          ],
          correct: "b",
          explanation:
            "manageAPIClients lets the holder create more clients with any rights. Combined with user management, one leaked secret becomes full tenant takeover.",
          conceptId: "nhi_blast_radius",
        },
      ],
    },
  ],
};

export const LEARNING_PATHS: LearningPath[] = [
  ADMIN_101,
  GOVERNANCE_101,
  { id: "sso-engineer", title: "SSO Engineer", audience: "Admins connecting apps", summary: "OIDC and SAML in depth: claims, attribute mapping, token debugging.", status: "planned", items: [] },
  { id: "mfa-passwordless", title: "MFA & Passwordless", audience: "Admins rolling out MFA", summary: "Factors, access policies and passkeys.", status: "planned", items: [] },
  { id: "helpdesk-ops", title: "Helpdesk & Operations", audience: "Support teams", summary: "Lockouts, lost devices, and reading the event log.", status: "planned", items: [] },
  { id: "developer-integrations", title: "Developer Integrations", audience: "App developers", summary: "SDKs, APIs and the MCP server.", status: "planned", items: [] },
];

export function getLearningPath(id: string): LearningPath | undefined {
  return LEARNING_PATHS.find((p) => p.id === id);
}

export function findLearningItem(itemId: string): { path: LearningPath; item: LearningItem } | undefined {
  for (const path of LEARNING_PATHS) {
    const item = path.items.find((i) => i.id === itemId);
    if (item) return { path, item };
  }
  return undefined;
}

export function isPracticeItem(item: LearningItem): item is MissionOrLab {
  return item.kind === "mission" || item.kind === "lab";
}
