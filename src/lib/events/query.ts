/**
 * Events query builder (Phase 7.5). Builds the GET /v1.0/events query string exactly as IBM's
 * getallevents reference describes, so the page can show learners the real API call.
 */
import { quotedList } from "@/lib/events/catalog";

export interface EventQuery {
  types: string[];
  /** Management resource filter; IBM: "The event_type filter must include management events". */
  resources: string[];
  filterKey?: string;
  filterValues: string[];
  fromMs: number;
  toMs: number;
  size: number;
  sortOrder: "desc" | "asc";
  afterTime?: string;
  afterId?: string;
}

export const MAX_SIZE = 1000; // IBM allows 10,000; Verify Studio caps a page at 1,000.

export interface BuiltQuery {
  qs: URLSearchParams;
  warnings: string[];
}

export function buildEventQuery(q: EventQuery): BuiltQuery {
  const warnings: string[] = [];
  const qs = new URLSearchParams();
  qs.set("from", String(Math.floor(q.fromMs)));
  qs.set("to", String(Math.floor(q.toMs)));
  qs.set("size", String(Math.min(MAX_SIZE, Math.max(1, Math.floor(q.size) || 50))));
  qs.set("sort_order", q.sortOrder);
  const types = quotedList(q.types);
  if (types) qs.set("event_type", types);
  const res = quotedList(q.resources);
  if (res) {
    if (q.types.length && !q.types.includes("management")) warnings.push("Resource filters only apply to management events; add Management to the event types.");
    qs.set("resource", res);
  }
  if (q.filterKey && /^[\w.]+$/.test(q.filterKey) && q.filterValues.length) {
    qs.set("filter_key", q.filterKey);
    qs.set("filter_value", quotedList(q.filterValues));
  }
  if (q.afterTime && q.afterId) {
    qs.set("after_time", q.afterTime);
    qs.set("after_id", q.afterId);
  }
  return { qs, warnings };
}

/** A readable form of the call, for learners. */
export function describeCall(qs: URLSearchParams): string {
  return `GET /v1.0/events?${[...qs.entries()].map(([k, v]) => `${k}=${v}`).join("&")}`;
}
