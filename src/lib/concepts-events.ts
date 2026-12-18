/** Event concepts (Phase 7.5). Quotes are from IBM's event payload references and getallevents. */
import type { ConceptEntry } from "@/lib/concepts";

export const EVENT_CONCEPTS: Record<string, ConceptEntry> = {
  verify_event: {
    id: "verify_event",
    term: "Verify event (audit event)",
    category: "Verify SaaS",
    whatItIs:
      "A record of something that happened: event_type (authentication, sso, management, token, privacy_consent, account_sync, and more), time, correlationid, data.* fields and geoip. Read with GET /v1.0/events (readReports).",
    whyItMatters: "Reports in the console are built on these. IBM: \"The default setting includes management, sso and authentication event types\"; others must be asked for.",
    inVerify: "Monitor → Reports, or GET /v1.0/events; webhooks for real time.",
  },
  management_event: {
    id: "management_event",
    term: "Management event",
    category: "Verify SaaS",
    whatItIs:
      "A change to configuration or a user. data.resource is what changed (user, group, application, entitlement, access_policy, theme, ...), data.action how, and data.performedby_type who: \"API, Device, System, or User\".",
    whyItMatters: "It answers \"who changed this?\". An API client name in performedby_clientname points at an integration rather than a person.",
    inVerify: "Monitor → Reports → Admin activity.",
  },
};
