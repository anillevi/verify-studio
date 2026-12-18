/** Guide for /lifecycle (Phase 7.3). Merged into MODULE_GUIDES. */
import type { ModuleGuideEntry } from "@/lib/module-guides";

export const LIFECYCLE_GUIDE: ModuleGuideEntry = {
  route: "/lifecycle",
  title: "Lifecycle & Access Reviews Guide",
  subtitle: "When someone leaves, who removes their accounts?",
  purpose:
    "Reads each app's account lifecycle (provisioning, deprovisioning, adoption policy), account compliance and certification campaigns, and explains what happens to app accounts when a user leaves, using IBM's documented behaviour.",
  howToSteps: [
    "Pick a leaver event and read the outcome per app.",
    "Read the findings and the Fix line under each.",
    "For apps that provision, check who owns each account; unmatched and orphaned accounts follow nobody.",
    "Check each campaign's end action: it decides what happens to access nobody reviewed.",
  ],
  verifyApis: ["GET /v1.0/applications/{id}", "GET /v1.0/applications/{id}/accounts?accountStats=true", "GET /v1.0/applications/{id}/reconciliation/status", "GET /v2.0/campaigns"],
  requiredEntitlements: ["manageAppAccessAdmin", "manageAccessCertification (for campaigns)"],
  tips: [
    {
      title: "Disabled isn't deprovisioned",
      detail: "IBM: disabling a user \"suspends or restores the account on the target application\" for accounts Verify owns. Accounts nobody owns aren't touched.",
    },
    {
      title: "Adoption before anything else",
      detail: "IBM: with no adoption attribute pair, \"all the accounts that are fetched from target are shown as unmatched.\" Add a pair, then run account sync.",
    },
    {
      title: "No Identity Governance?",
      detail: "If the certification API doesn't return a campaign list, the tenant may not have Identity Governance or the API client lacks manageAccessCertification. The page says so instead of guessing.",
    },
  ],
  links: [
    { title: "IBM: Managing an account lifecycle", url: "https://www.ibm.com/docs/en/security-verify?topic=applications-managing-account-lifecycle", source: "IBM Docs", summary: "Provisioning, deprovisioning, grace period and deprovision action." },
    { title: "IBM: Setting account synchronization", url: "https://www.ibm.com/docs/en/security-verify?topic=applications-setting-account-synchronization-application", source: "IBM Docs", summary: "Adoption policy, remediation policy and reverse attribute mapping." },
    { title: "IBM: Creating a campaign", url: "https://www.ibm.com/docs/en/security-verify?topic=certification-creating-campaign", source: "IBM Docs", summary: "Campaign types, reviewers, when decisions take effect and end actions." },
  ],
};
