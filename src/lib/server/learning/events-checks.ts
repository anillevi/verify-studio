/**
 * Lab checks for "Read the audit trail" (Phase 7.5), scenario "who-removed-access".
 * The learner must find the event (filtering to management/entitlement), then name who made the
 * change and what it was. Guessing without querying fails the "filtered" check.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { LAB_ANSWER } from "@/lib/server/sandbox/events-lab";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

export const EVENTS_LAB_CHECKS: Record<string, Check> = {
  "ev-filtered": (s) =>
    s.eventsLab.queries.some((q) => q.types.includes("management") && (q.resources.includes("entitlement") || q.types.length === 1))
      ? { passed: true }
      : { passed: false, detail: "Narrow the search: event type Management (optionally resource entitlement) instead of reading every token event." },
  "ev-actor": (s) => {
    const a = s.eventsLab.answers.actor;
    if (!a) return { passed: false, detail: "Record who made the change." };
    return a === LAB_ANSWER.actor ? { passed: true } : { passed: false, detail: "Not quite: look at performedby_type and performedby_clientname on the event." };
  },
  "ev-change": (s) => {
    const c = s.eventsLab.answers.change;
    if (!c) return { passed: false, detail: "Record what changed." };
    return c === LAB_ANSWER.change ? { passed: true } : { passed: false, detail: "Not quite: look at the event's resource and action." };
  },
};
