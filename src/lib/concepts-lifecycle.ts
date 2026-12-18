/**
 * Account lifecycle and certification concepts (Phase 7.3). Quotes are from IBM's "Managing an
 * account lifecycle", "Setting account synchronization for the application" and "Creating a campaign".
 */
import type { ConceptEntry } from "@/lib/concepts";

export const LIFECYCLE_CONCEPTS: Record<string, ConceptEntry> = {
  provisioning: {
    id: "provisioning",
    term: "Account provisioning",
    category: "Governance",
    whatItIs: "Verify creating the user's account in the target app. IBM: Enabled \"Creates an account when the entitlement is assigned to a user.\" Disabled: \"The account is created outside of Verify.\"",
    whyItMatters: "Single sign-on decides who can sign in; the app account is what holds their data and permissions. If Verify doesn't create it, someone else must also remove it.",
    inVerify: "Applications → app → Account lifecycle (API: provisioning.policies.provPolicy).",
  },
  deprovisioning: {
    id: "deprovisioning",
    term: "Deprovisioning and grace period",
    category: "Governance",
    whatItIs:
      "IBM: Enabled \"An account is deprovisioned when the entitlement is removed from a user.\" The deprovision action is \"either suspend or delete\"; with delete, the account stays suspended for the grace period (default 30 days) first.",
    whyItMatters: "Leavers and movers keep app access when this is off. Separately, disabling a user in Verify suspends their provisioned accounts.",
    inVerify: "Applications → app → Account lifecycle (deProvPolicy, deProvAction, gracePeriod).",
  },
  adoption_policy: {
    id: "adoption_policy",
    term: "Account sync and adoption",
    category: "Governance",
    whatItIs:
      "Account sync fetches the app's accounts. The adoption policy \"associates Verify users as owners of the target accounts\" by attribute pairs. \"Any accounts for which an owner cannot be found is marked as unmatched.\"",
    whyItMatters: "An account with no owner doesn't follow anyone's status and isn't reviewed in entitlement campaigns. Accounts created by hand in the app are the usual source.",
    inVerify: "Applications → app → Account sync → Adoption policy → + Attribute pairs.",
  },
  certification_campaign: {
    id: "certification_campaign",
    term: "Access certification campaign",
    category: "Governance",
    whatItIs:
      "A scheduled review where reviewers approve or reject access. Types: user entitlement, group entitlement, account, group membership. At the end, unreviewed items get the end action: Take no action (default), Approve all or Reject all.",
    whyItMatters: "Auditors rely on reviews. A campaign that approves everything unreviewed produces a clean report without anyone looking.",
    inVerify: "Applications → Access certification. API: GET /v2.0/campaigns (manageAccessCertification), field overdueAction.",
  },
};
