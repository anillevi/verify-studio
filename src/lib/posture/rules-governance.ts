/**
 * Identity & governance posture rules (pillar "governance"). Each rule mirrors a finding raised
 * by a Phase 7 module's own review, so the logic, IBM quotes and sources live in one place:
 * - identity sources: src/lib/idsources/review.ts (IBM "Managing identity providers",
 *   "Managing sign-in options")
 * - lifecycle: src/lib/lifecycle/leaver.ts (IBM "Managing an account lifecycle", "Setting account
 *   synchronization", "Creating a campaign")
 * - privacy: src/lib/privacy/review.ts (IBM "Managing privacy rules", "Managing the privacy policy")
 * Console menu paths come from those modules' lessons. Deep links open the console home, since
 * the exact /ui/admin paths for these screens aren't verified.
 */
import type { FeedId } from "@/lib/posture/feeds";
import type { PostureRule } from "@/lib/posture/rules";
import type { ResourceType } from "@/lib/posture/types";

const DOCS = "https://www.ibm.com/docs/en/security-verify?topic=";
const IDP_DOC = { label: "IBM Verify: Managing identity providers", url: `${DOCS}authentication-managing-identity-providers` };
const SIGNIN_DOC = { label: "IBM Verify: Managing sign-in options", url: `${DOCS}security-managing-sign-in-options` };
const LC_DOC = { label: "IBM Verify: Managing an account lifecycle", url: `${DOCS}applications-managing-account-lifecycle` };
const SYNC_DOC = { label: "IBM Verify: Setting account synchronization", url: `${DOCS}applications-setting-account-synchronization-application` };
const CAMPAIGN_DOC = { label: "IBM Verify: Creating a campaign", url: `${DOCS}certification-creating-campaign` };
const PRIV_RULES_DOC = { label: "IBM Verify: Managing privacy rules", url: `${DOCS}policy-managing-privacy-rules` };
const PRIV_POLICY_DOC = { label: "IBM Verify: Managing the privacy policy", url: `${DOCS}consent-data-privacy-policy` };

interface GovSpec {
  id: string;
  feed: FeedId;
  severity: "high" | "medium" | "low";
  resourceType: ResourceType;
  title: string;
  rationale: string;
  fix: string;
  consolePath: string;
  studioHref: string;
  sources: { label: string; url: string }[];
  limits?: string;
}

const SPECS: GovSpec[] = [
  {
    id: "IDS-NONE", feed: "idsources", severity: "high", resourceType: "Identity Source",
    title: "No identity source is enabled",
    rationale: "Nobody can sign in: IBM requires at least one enabled identity provider.",
    fix: "Enable Cloud Directory or your enterprise provider.",
    consolePath: "Authentication → Identity providers", studioHref: "/identity-sources", sources: [IDP_DOC],
  },
  {
    id: "IDS-NO-ADMIN", feed: "idsources", severity: "high", resourceType: "Identity Source",
    title: "Admins have no sign-in option",
    rationale: "If no enabled source is shown to administrators, the admin console has no way in. Social providers can't be used for the admin console.",
    fix: "Show at least one non-social source (Cloud Directory, IBMid or enterprise) to administrators.",
    consolePath: "Security → Sign-in options", studioHref: "/identity-sources", sources: [SIGNIN_DOC, IDP_DOC],
  },
  {
    id: "IDS-SECRET-READABLE", feed: "idsources", severity: "medium", resourceType: "Identity Source",
    title: "Identity provider secret readable through the API",
    rationale: "The provider's client secret comes back in clear text, so any API client with readIdentitySources can copy it and impersonate your app at the provider.",
    fix: "Rotate the secret at the provider and re-enter it; keep readIdentitySources to trusted API clients.",
    consolePath: "Authentication → Identity providers", studioHref: "/identity-sources", sources: [IDP_DOC],
    limits: "Verify Studio reports only which keys are unmasked; it never shows their values.",
  },
  {
    id: "IDS-SOCIAL-JIT", feed: "idsources", severity: "medium", resourceType: "Identity Source",
    title: "Social sign-in creates accounts for anyone",
    rationale: "Just-in-time provisioning without identity linking creates a shadow account for every first sign-in, so any person with that social account becomes a user.",
    fix: "Assign this source only to apps that should accept public sign-ups, or turn on identity linking.",
    consolePath: "Authentication → Identity providers → provider → Identity linking", studioHref: "/identity-sources", sources: [IDP_DOC],
  },
  {
    id: "IDS-UNUSED", feed: "idsources", severity: "low", resourceType: "Identity Source",
    title: "Disabled identity source still configured",
    rationale: "A disabled source keeps its client credentials in the tenant.",
    fix: "Delete it if it's no longer needed, and revoke the app at the provider.",
    consolePath: "Authentication → Identity providers", studioHref: "/identity-sources", sources: [IDP_DOC],
  },
  {
    id: "LC-DEPROV-OFF", feed: "lifecycle", severity: "high", resourceType: "App Lifecycle",
    title: "Leavers keep their app accounts",
    rationale: "Verify creates accounts in the app but never removes them, so someone who leaves keeps access there until someone deletes the account by hand.",
    fix: "Enable deprovisioning and choose a deprovision action.",
    consolePath: "Applications → app → Account lifecycle", studioHref: "/lifecycle", sources: [LC_DOC],
  },
  {
    id: "LC-NO-ADOPTION", feed: "lifecycle", severity: "medium", resourceType: "App Lifecycle",
    title: "No adoption rule, so app accounts have no owner",
    rationale: "Without a matching attribute every account read from the app is unmatched, so none can be tied to a person, deprovisioned or reviewed.",
    fix: "Add an adoption policy attribute pair.",
    consolePath: "Applications → app → Account sync → Adoption policy", studioHref: "/lifecycle", sources: [SYNC_DOC, LC_DOC],
  },
  {
    id: "LC-UNMATCHED", feed: "lifecycle", severity: "medium", resourceType: "App Lifecycle",
    title: "App accounts without an owner",
    rationale: "Orphan accounts aren't removed when someone leaves and don't show up in certification campaigns.",
    fix: "Check the adoption attribute pair, or assign owners from the app's Accounts view.",
    consolePath: "Applications → app → Accounts", studioHref: "/lifecycle", sources: [SYNC_DOC, LC_DOC],
  },
  {
    id: "LC-REVERSE-MISSING", feed: "lifecycle", severity: "low", resourceType: "App Lifecycle",
    title: "Remediation has nothing mapped back",
    rationale: "Remediation is set to update Verify from the app, which IBM says needs at least one reverse mapping.",
    fix: "Add at least one reverse attribute mapping.",
    consolePath: "Applications → app → Account sync → Reverse attribute mapping", studioHref: "/lifecycle", sources: [SYNC_DOC, LC_DOC],
  },
  {
    id: "CERT-APPROVE-ALL", feed: "lifecycle", severity: "high", resourceType: "Certification Campaign",
    title: "Campaign approves everything nobody reviewed",
    rationale: "With the end action Approve all, a reviewer who ignores the campaign certifies all access.",
    fix: "Set the end action to Take no action or Reject all, and turn on reminders.",
    consolePath: "Applications → Access certification → campaign", studioHref: "/lifecycle", sources: [CAMPAIGN_DOC],
  },
  {
    id: "PRIV-NO-POLICY", feed: "privacy", severity: "medium", resourceType: "Privacy Policy",
    title: "Privacy policy has no rules",
    rationale: "Purposes exist but no rule decides whether data may be used for them.",
    fix: "Add rules to the data privacy policy.",
    consolePath: "Data privacy & consent → Data privacy policy", studioHref: "/privacy", sources: [PRIV_POLICY_DOC],
  },
  {
    id: "PRIV-RULE-SHADOWED", feed: "privacy", severity: "high", resourceType: "Privacy Policy",
    title: "A catch-all privacy rule hides the rules after it",
    rationale: "A rule with no conditions always triggers, so the rules placed after it are never reached.",
    fix: "Move the rule with no conditions to the end of the policy, or give it conditions.",
    consolePath: "Data privacy & consent → Data privacy policy → Edit policy", studioHref: "/privacy", sources: [PRIV_POLICY_DOC, PRIV_RULES_DOC],
    limits: "Assumes the first triggering rule decides; IBM doesn't state this in so many words.",
  },
  {
    id: "PRIV-ALLOW-IGNORES-CONSENT", feed: "privacy", severity: "high", resourceType: "Privacy Policy",
    title: "Privacy rule asks for consent but ignores the answer",
    rationale: "IBM: Allow and Deny are explicit decisions made regardless of the user's consent, so an opt-in rule that allows uses data even after the user opted out.",
    fix: "Set the decision to Explicit consent (or Implicit consent for opt-out style).",
    consolePath: "Data privacy & consent → Rules", studioHref: "/privacy", sources: [PRIV_RULES_DOC],
  },
  {
    id: "PRIV-PRECHECKED", feed: "privacy", severity: "medium", resourceType: "Privacy Policy",
    title: "Opt-in consent pre-selected",
    rationale: "A pre-ticked opt-in records consent the user may never have given.",
    fix: "Edit the rule and clear \"Opt-in consent is selected by default\".",
    consolePath: "Data privacy & consent → Rules", studioHref: "/privacy", sources: [PRIV_RULES_DOC],
  },
  {
    id: "PRIV-RULE-EXPIRED", feed: "privacy", severity: "low", resourceType: "Privacy Policy",
    title: "Privacy rule has expired",
    rationale: "Its lifetime has ended, so it no longer applies.",
    fix: "Extend its lifetime or remove it from the policy.",
    consolePath: "Data privacy & consent → Rules", studioHref: "/privacy", sources: [PRIV_RULES_DOC],
  },
];

export const GOVERNANCE_RULES: PostureRule[] = SPECS.map((s) => ({
  id: s.id,
  version: 1,
  severity: s.severity,
  pillar: "governance",
  feed: s.feed,
  title: s.title,
  rationale: s.rationale,
  fix: s.fix,
  consolePath: s.consolePath,
  adminPath: "/ui/admin",
  studioHref: s.studioHref,
  sources: s.sources,
  ...(s.limits ? { limits: s.limits } : {}),
  evaluate: (input) =>
    (input.feeds?.[s.feed].findings ?? [])
      .filter((f) => f.id === s.id)
      .map((f) => ({ resourceId: f.resourceId, resourceName: f.resourceName, resourceType: s.resourceType, detail: `${f.title}. ${f.detail}` })),
}));
