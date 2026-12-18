/**
 * Learning path: events and reports (Phase 7.5). Checks: src/lib/server/learning/events-checks.ts.
 * Facts quote IBM's "Event types and payloads", "Management event payload", the getallevents
 * reference and the "Pulling activity and event data" guide.
 */
import type { LearningPath } from "@/lib/learning/content-types";

const DOCS = "https://www.ibm.com/docs/en/security-verify?topic=";
const TYPES_DOC = { label: "IBM Verify: Event types and payloads", url: `${DOCS}reports-event-types-payloads` };
const MGMT_DOC = { label: "IBM Verify: Management event payload", url: `${DOCS}payloads-management-event-payload` };
const API_DOC = { label: "IBM Verify API: Get all events", url: "https://docs.verify.ibm.com/verify/reference/getallevents" };
const PULL_DOC = { label: "IBM Verify developer guide: Pulling activity and event data", url: "https://docs.verify.ibm.com/verify/docs/pulling-event-data" };

export const EVENTS_101: LearningPath = {
  id: "events",
  title: "Read the audit trail: events and reports",
  audience: "Admins asked \"who changed this?\" or \"why can't I sign in?\"",
  summary:
    "Every sign-in, SSO, token and change in Verify leaves an event. Learn the event types, how to filter the Events API, and how to read a management event to find who did what.",
  status: "available",
  items: [
    {
      id: "m-event-types",
      kind: "mission",
      title: "Tour the event types",
      minutes: 5,
      scenario: "healthy",
      why: "The console's reports are views over these events. Knowing the types tells you where to look.",
      steps: [
        { text: "Open Events & Reports and load the last 24 hours with no type selected.", href: "/events" },
        { text: "Note which types come back: IBM's default is management, sso and authentication." },
        { text: "Add Token and reload. On a busy tenant tokens usually outnumber everything else." },
        { text: "Open one event and read \"What this means\" and the hidden fields note." },
      ],
      checks: [],
      hints: {
        nudge: "Compare the type counts with and without Token.",
        pointer: "IBM: \"The default setting includes management, sso and authentication event types.\"",
        solution: "Without event_type you get management, sso and authentication only; token, privacy_consent, account_sync and others must be asked for.",
      },
      adminConsolePath: "Monitor → Reports",
      takeaway: "Ask for the event types you need: some, like token, aren't in the default set.",
      sources: [TYPES_DOC, API_DOC],
    },
    {
      id: "lab-who-removed-access",
      kind: "lab",
      title: "Lab: who took away Marcus's CRM access?",
      minutes: 10,
      scenario: "who-removed-access",
      ticket:
        "IAM-5120 · Marcus Chen (sales) could open Salesforce CRM yesterday. Today it says he isn't entitled. Nobody on the IAM team admits to changing anything. Find out who removed his access and how, so we can stop it happening again.",
      why: "\"Who changed this?\" is the most common audit question. The answer is a management event, hidden among many others.",
      steps: [
        { text: "Open Events & Reports for the last 48 hours.", href: "/events" },
        { text: "Find Marcus's failed SSO. When did it start failing?" },
        { text: "Filter to event type Management, resource entitlement." },
        { text: "Open the revoke event and read performedby_type and performedby_clientname." },
        { text: "Record your answer in the lab panel." },
      ],
      checks: [
        { id: "ev-filtered", label: "You filtered to management events" },
        { id: "ev-actor", label: "You named who made the change" },
        { id: "ev-change", label: "You named what changed" },
      ],
      hints: {
        nudge: "Failed SSO is the symptom. The cause is a change made before it: a management event.",
        pointer: "IBM: data.performedby_type is \"API, Device, System, or User\", and resource entitlement means \"Entitlement: granted, revoked\".",
        solution: "Management · entitlement · revoked, 18 hours ago, performedby_type api, performedby_clientname hr-sync-job: an API client revoked his entitlement.",
      },
      adminConsolePath: "Monitor → Reports → Admin activity",
      takeaway: "Start from the symptom's time, then filter management events; performedby_type tells you whether a person or an integration did it.",
      sources: [MGMT_DOC, API_DOC],
    },
    {
      id: "quiz-events",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice on event types and the Events API.",
      passMark: 3,
      sources: [TYPES_DOC, MGMT_DOC, API_DOC, PULL_DOC],
      questions: [
        {
          id: "q-ev-default",
          prompt: "You call GET /v1.0/events with no event_type. Which types come back?",
          options: [
            { id: "a", text: "Management, sso and authentication" },
            { id: "b", text: "Every event type" },
            { id: "c", text: "Authentication only" },
            { id: "d", text: "Management and token" },
          ],
          correct: "a",
          explanation: "IBM: \"The default setting includes management, sso and authentication event types.\" Others, like token, must be asked for.",
          conceptId: "verify_event",
        },
        {
          id: "q-ev-resource",
          prompt: "You set resource=\"entitlement\" and event_type=\"sso\". What happens to the resource filter?",
          options: [
            { id: "a", text: "It has no effect: resource filters management events" },
            { id: "b", text: "It returns SSO events for entitled apps" },
            { id: "c", text: "The API returns an error" },
            { id: "d", text: "It filters SSO events by application" },
          ],
          correct: "a",
          explanation: "IBM: \"The event_type filter must include management events to filter by resource type.\"",
          conceptId: "verify_event",
        },
        {
          id: "q-ev-actor",
          prompt: "Which field tells you whether a change was made by a person or by an integration?",
          options: [
            { id: "a", text: "data.performedby_type" },
            { id: "b", text: "data.subtype" },
            { id: "c", text: "data.realm" },
            { id: "d", text: "correlationid" },
          ],
          correct: "a",
          explanation: "IBM: data.performedby_type is \"API, Device, System, or User\". performedby_clientname names the API client.",
          conceptId: "management_event",
        },
        {
          id: "q-ev-paging",
          prompt: "A query matches more events than one response can hold. How do you get the next batch?",
          options: [
            { id: "a", text: "Send the time and id from search_after as after_time and after_id" },
            { id: "b", text: "Add page=2" },
            { id: "c", text: "Raise size above 10,000" },
            { id: "d", text: "Shift the from time forward by one second" },
          ],
          correct: "a",
          explanation: "IBM: \"To get the next batch of events, use the time and id from the search_after object in the response from the current call\". The maximum size is 10,000.",
          conceptId: "verify_event",
        },
      ],
    },
  ],
};
