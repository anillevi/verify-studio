/** Guide for /events (Phase 7.5). Merged into MODULE_GUIDES. */
import type { ModuleGuideEntry } from "@/lib/module-guides";

export const EVENTS_GUIDE: ModuleGuideEntry = {
  route: "/events",
  title: "Events & Reports Guide",
  subtitle: "Who did what, when, and what does this event mean?",
  purpose:
    "Builds GET /v1.0/events queries the way IBM documents them (quoted type and resource lists, search_after paging), shows the exact call, and explains each event using IBM's payload references.",
  howToSteps: [
    "Pick event types. None means IBM's default: management, sso and authentication.",
    "For \"who changed this?\", pick Management and a resource such as entitlement or application.",
    "Open an event and read \"What this means\": performedby_type is API, Device, System or User.",
    "Use correlationid to find related events, and Load more to page with search_after.",
  ],
  verifyApis: ["GET /v1.0/events"],
  requiredEntitlements: ["readReports"],
  tips: [
    {
      title: "Token events dominate",
      detail: "Token issuance is logged for every client credentials call, so a busy tenant has far more token events than anything else. Leave Token off unless you need it.",
    },
    {
      title: "Resource needs Management",
      detail: "IBM: \"The event_type filter must include management events to filter by resource type.\"",
    },
    {
      title: "Credentials stay on the server",
      detail: "Live token and SSO events include the issued id_token. Verify Studio removes it, token hashes, session ids and SAML assertions before anything reaches the browser.",
    },
  ],
  links: [
    { title: "IBM: Event types and payloads", url: "https://www.ibm.com/docs/en/security-verify?topic=reports-event-types-payloads", source: "IBM Docs", summary: "Every event type and the console report built on it." },
    { title: "IBM: Management event payload", url: "https://www.ibm.com/docs/en/security-verify?topic=payloads-management-event-payload", source: "IBM Docs", summary: "Resources, actions and performedby fields." },
    { title: "IBM Verify API: Get all events", url: "https://docs.verify.ibm.com/verify/reference/getallevents", source: "IBM Verify Developer", summary: "Filters, limits and search_after paging." },
    { title: "IBM Verify developer guide: Pulling activity and event data", url: "https://docs.verify.ibm.com/verify/docs/pulling-event-data", source: "IBM Verify Developer", summary: "SIEM-style pulling with search_after." },
  ],
};
