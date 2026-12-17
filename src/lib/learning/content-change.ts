/**
 * Learning path: change management with Verify Sync (Dev → Stage → Prod). Phase 4.2.
 * Checks: src/lib/server/learning/sync-checks.ts.
 */
import type { LearningPath } from "@/lib/learning/content-types";

const REF = "https://docs.verify.ibm.com/verify/reference";
const RFC9700 = "https://www.rfc-editor.org/rfc/rfc9700";

export const CHANGE_101: LearningPath = {
  id: "change-management",
  title: "Change management: Dev → Stage → Prod",
  audience: "Admins who look after more than one Verify tenant",
  summary:
    "Make a change once in Dev, record it in a snapshot file, review it, and promote it with a plan you can read before Prod changes. Learn what should differ per environment, and what must never be copied.",
  status: "available",
  items: [
    {
      id: "m-promote-first-app",
      kind: "mission",
      title: "Promote a new app from Dev to Prod",
      minutes: 8,
      scenario: "promotion-drift",
      why: "Re-creating an app by hand in each tenant is where typos and drift start. Promotion copies exactly what was tested in Dev.",
      steps: [
        { text: "Open Verify Sync and export the practice tenant's snapshot. This is what Prod looks like today.", href: "/sync" },
        { text: "Load the practice Dev file. Its redirect URIs use the Dev host; the mapping turns them into the Prod host." },
        { text: "Build the plan. Read each step: create, update, or not promoted, and why." },
        { text: "Select only 'Orders Portal', type the tenant name, and apply. Then run the check." },
      ],
      checks: [
        { id: "sync-exported", label: "You exported the target's snapshot" },
        { id: "sync-planned", label: "You built a dry-run plan" },
        { id: "sync-orders-created", label: "'Orders Portal' was created on Prod through Verify Sync" },
        { id: "sync-orders-prod-uri", label: "Its redirect URI points at the Prod host" },
      ],
      hints: {
        nudge: "Where does the plan show which host the redirect URI will use?",
        pointer: "Keep the mapping https://dev.acme-portal.example → https://portal.acme.example before building the plan.",
        solution: "Export, Use the practice Dev file, Build plan, tick only Orders Portal, type 'Practice Tenant', Apply.",
      },
      adminConsolePath: "Applications → Orders Portal → Sign-on",
      takeaway: "A snapshot file plus a dry-run plan means Prod gets exactly what Dev tested, with per-environment values swapped in.",
      sources: [
        { label: "Verify API: Create an application", url: `${REF}/createapplication` },
        { label: "Verify API: Update an application (replaces the whole app)", url: `${REF}/updateapplication` },
      ],
    },
    {
      id: "lab-sync-ropc",
      kind: "lab",
      title: "Lab: a Dev shortcut that mustn't reach Prod",
      minutes: 10,
      scenario: "promotion-drift",
      ticket:
        "CHG-118 · Release 4.2 to Prod: the new Orders Portal and the report job's new entitlement. Note from Dev: 'we turned on password login on Invoice Viewer for the load-test script'.",
      why: "Dev tenants collect shortcuts for testing. A blind copy ships them to production.",
      steps: [
        { text: "Load the practice Dev file in Verify Sync and build the plan.", href: "/sync" },
        { text: "Find the step marked 'weakens security' and read the field change." },
        { text: "Apply the release without that change. The report job's change also needs your explicit OK: read why." },
      ],
      checks: [
        { id: "sync-orders-created", label: "Orders Portal is on Prod" },
        { id: "sync-report-promoted", label: "The report job has readReports on Prod" },
        { id: "sync-no-ropc", label: "Prod's Invoice Viewer still refuses the password (ROPC) grant" },
      ],
      hints: {
        nudge: "Which grant did the Dev note say was turned on?",
        pointer: "Invoice Viewer's step changes grantTypes.ropc from false to true. RFC 9700 says ROPC MUST NOT be used.",
        solution: "Untick Invoice Viewer. Tick Nightly Report Job and accept its added entitlement (it's the job's documented need). Type the tenant name and apply.",
      },
      adminConsolePath: "Applications → Invoice Viewer → Sign-on → Grant types",
      takeaway: "Promote a release, not a tenant. Review every change that weakens security, and leave test shortcuts in Dev.",
      sources: [
        { label: "RFC 9700 §2.4: ROPC MUST NOT be used", url: RFC9700 },
        { label: "Verify API: Update an API client", url: `${REF}/updateapiclient` },
      ],
    },
    {
      id: "lab-sync-hotfix",
      kind: "lab",
      title: "Lab: someone hot-fixed Prod in the console",
      minutes: 8,
      scenario: "prod-hotfix",
      ticket:
        "CHG-121 · Ship Orders Portal to Prod. Last night on-call added a second redirect URI to Invoice Viewer directly in Prod to fix an outage.",
      why: "A change made only in Prod is drift. Promoting the old Dev file over it quietly undoes the fix.",
      steps: [
        { text: "Load the practice Dev file and build the plan.", href: "/sync" },
        { text: "Look at Invoice Viewer's step: compare 'Now in target' with 'After promotion'." },
        { text: "Ship Orders Portal without undoing the hotfix." },
      ],
      checks: [
        { id: "sync-hotfix-others-shipped", label: "Orders Portal is on Prod" },
        { id: "sync-hotfix-kept", label: "The hotfix redirect URI is still on Prod" },
      ],
      hints: {
        nudge: "Which value is in Prod but not in the Dev file?",
        pointer: "Invoice Viewer's redirectUris lose …/invoices/callback-v2 after promotion. An update replaces the whole app.",
        solution: "Untick Invoice Viewer, apply Orders Portal. Then add the URI in Dev, so the next export includes it.",
      },
      adminConsolePath: "Applications → Invoice Viewer → Sign-on → Redirect URIs",
      takeaway: "Before promoting, check for changes made only in the target. Bring hotfixes back to Dev first, so the file stays the source of truth.",
      sources: [{ label: "Verify API: Update an application (replaces the whole app)", url: `${REF}/updateapplication` }],
    },
    {
      id: "quiz-change",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice for promotion.",
      passMark: 4,
      sources: [
        { label: "Verify API: Update an application", url: `${REF}/updateapplication` },
        { label: "Verify API: Create an API client", url: `${REF}/createapiclient` },
      ],
      questions: [
        {
          id: "q-chg-ids",
          prompt: "Why does a snapshot match apps by name rather than by id?",
          options: [
            { id: "a", text: "Each tenant gives the same app a different id and client ID, so ids never match across tenants" },
            { id: "b", text: "Names are shorter to store" },
            { id: "c", text: "The Verify API doesn't return ids" },
            { id: "d", text: "Ids change every time you sign in" },
          ],
          correct: "a",
          explanation: "Ids and client IDs are generated per tenant when an app is created. Only something you chose, like the name, is the same in Dev and Prod.",
        },
        {
          id: "q-chg-put",
          prompt: "Prod has a redirect URI that isn't in the Dev file. What happens if you promote the app?",
          options: [
            { id: "a", text: "It's removed: an update replaces the whole application" },
            { id: "b", text: "It's kept, because updates only add values" },
            { id: "c", text: "Verify merges the two lists" },
            { id: "d", text: "The promotion fails with 409" },
          ],
          correct: "a",
          explanation: "PUT /v1.0/applications/{id} replaces the application. The plan shows it as 'Now in target' vs 'After promotion' so you can catch it.",
        },
        {
          id: "q-chg-map",
          prompt: "What should differ between Dev and Prod and be mapped rather than copied?",
          options: [
            { id: "a", text: "Hosts in redirect URIs and ACS URLs" },
            { id: "b", text: "Whether PKCE is required" },
            { id: "c", text: "Which grant types are on" },
            { id: "d", text: "API client entitlements" },
          ],
          correct: "a",
          explanation: "Environment hosts are meant to differ. Security settings like PKCE, grants and entitlements should be the same unless you've decided otherwise.",
        },
        {
          id: "q-chg-stale",
          prompt: "You built a plan, then a colleague changed Prod before you clicked Apply. What does Verify Studio do?",
          options: [
            { id: "a", text: "Refuses, and asks you to build a new plan" },
            { id: "b", text: "Applies the plan and overwrites the colleague's change" },
            { id: "c", text: "Applies only steps the colleague didn't touch" },
            { id: "d", text: "Asks the colleague to approve" },
          ],
          correct: "a",
          explanation: "Apply re-reads the target and compares it with what the plan was built against. A plan you reviewed is only valid for the tenant you reviewed.",
        },
        {
          id: "q-chg-secret",
          prompt: "Why isn't an API client's secret in the snapshot file?",
          options: [
            { id: "a", text: "Files go into git; a secret there is a leak. A promoted client gets a new secret in each tenant" },
            { id: "b", text: "Secrets are too long for JSON" },
            { id: "c", text: "Verify encrypts secrets in the file" },
            { id: "d", text: "Secrets are the same in every tenant" },
          ],
          correct: "a",
          explanation: "Each tenant issues its own secret when the client is created; it's shown once. Keep it in a secret manager, never in config files.",
        },
      ],
    },
  ],
};
