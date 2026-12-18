/**
 * "What does this event mean?" (Phase 7.5). Turns one raw Verify event into a plain sentence,
 * using the field meanings IBM documents in the event payload references.
 */
import { AUTH_SUBTYPES, MANAGEMENT_RESOURCES, PERFORMED_BY, typeInfo } from "@/lib/events/catalog";
import { redactEventData } from "@/lib/events/redact";

type Json = Record<string, unknown>;

export interface ExplainedEvent {
  id: string;
  time: number;
  type: string;
  subtype?: string;
  action?: string;
  resource?: string;
  result: "success" | "failure" | "other";
  /** Who it was about (user name), or who did it for management events. */
  who?: string;
  actor?: { type: string; name?: string };
  target?: string;
  app?: string;
  /** IBM message id from data.cause / data.messageid, e.g. CSIAQ0155E. */
  messageId?: string;
  cause?: string;
  country?: string;
  correlationId?: string;
  summary: string;
  meaning: string;
  report?: string;
  data: Json;
  hidden: string[];
}

const s = (v: unknown) => (typeof v === "string" && v.trim() && v.trim().toUpperCase() !== "UNKNOWN" ? v.trim() : undefined);
const VERB: Record<string, string> = { login: "signed in", logout: "signed out", authenticate: "authenticated" };

export function explainEvent(raw: Json, idx = 0): ExplainedEvent {
  const d = (raw.data ?? {}) as Json;
  const geo = (raw.geoip ?? {}) as Json;
  const type = (s(raw.event_type) ?? s(raw.type) ?? "unknown").toLowerCase();
  const subtype = s(d.subtype) ?? s(raw.subtype);
  const action = s(d.action);
  const resource = s(d.resource);
  const r = (s(d.result) ?? "").toLowerCase();
  const result = r.startsWith("succ") ? "success" : r.startsWith("fail") ? "failure" : "other";
  const cause = s(d.cause);
  const messageId = s(d.messageid) ?? cause?.match(/\b[A-Z]{5}\d{4}[EWI]\b/)?.[0];
  const actorType = s(d.performedby_type)?.toLowerCase();
  const actorName = s(d.performedby_clientname) ?? s(d.performedby_username) ?? s(d.perfomedby_username);
  const who = s(d.username) ?? s(d.targetid_username) ?? s(d.target_username);
  const app = s(d.applicationname) ?? s((raw.application_info as Json | undefined)?.name) ?? s(d.client_name);
  const target = s(d.targetid_username) ?? s(d.entitlementname) ?? s(d.group_name) ?? s(d.applicationname) ?? s(d.target);
  const info = typeInfo(type);
  const failed = result === "failure" ? " and it failed" : "";
  let summary: string;
  let meaning = info?.what ?? "An event type Verify Studio doesn't describe yet.";

  if (type === "management") {
    const by = actorType ? `${PERFORMED_BY[actorType] ?? actorType}${actorName ? ` (${actorName})` : ""}` : "Someone";
    summary = `${by[0].toUpperCase()}${by.slice(1)} ${action ?? "changed"} ${resource ? resource.replace(/_/g, " ") : "a resource"}${target ? ` "${target}"` : ""}${failed}.`;
    if (resource && MANAGEMENT_RESOURCES[resource]) meaning = `Resource "${resource}": ${MANAGEMENT_RESOURCES[resource]}. performedby_type says who made the change: API, Device, System, or User.`;
  } else if (type === "authentication") {
    const how = subtype ? AUTH_SUBTYPES[subtype.toLowerCase()] ?? subtype : "a sign-in step";
    summary = `${who ?? "A user"} ${VERB[action ?? "login"] ?? action} with ${how}${failed}.`;
    meaning = `Authentication subtype "${subtype ?? "?"}"${subtype && AUTH_SUBTYPES[subtype.toLowerCase()] ? `: ${AUTH_SUBTYPES[subtype.toLowerCase()]}` : ""}. realm is the identity source the user came from.`;
  } else if (type === "sso") {
    summary = `${who ?? "A user"} was sent to ${app ?? "an application"} over ${subtype ?? "SSO"}${failed}.`;
    meaning = "An SSO event: subtype is the protocol, applicationid the target app. Failures usually name the cause with a CSIA… message id.";
  } else if (type === "token") {
    const tt = (s(d.token_type) ?? "token").split(/\s+/).join(" + ");
    summary = `${tt[0].toUpperCase()}${tt.slice(1)} ${action ?? "issued"} to ${s(d.client_name) ?? "a client"}${s(d.grant_type) ? ` (${s(d.grant_type)})` : ""}${who ? ` for ${who}` : ""}${failed}.`;
    meaning = "A token event. Verify Studio removes the token itself, token hashes and session ids before showing the event.";
  } else {
    summary = `${info?.label ?? type} event${action ? `: ${action}` : ""}${failed}.`;
  }
  if (result === "failure" && cause) summary += ` Cause: ${cause}`;

  const { data, removed } = redactEventData(d);
  return {
    id: s(raw.id) ?? `evt-${idx}`,
    time: Number(raw.time) || 0,
    type,
    subtype,
    action,
    resource,
    result,
    who,
    actor: actorType ? { type: actorType, name: actorName } : undefined,
    target,
    app,
    messageId,
    cause,
    country: s(geo.country_iso_code) ?? s(geo.country_name),
    correlationId: s(raw.correlationid) ?? s(d.correlationid),
    summary,
    meaning,
    report: info?.usedFor[0],
    data,
    hidden: removed,
  };
}

export interface EventGroup {
  key: string;
  label: string;
  count: number;
  failures: number;
}

/** Counts by type and (resource or subtype), for the overview. */
export function groupEvents(events: ExplainedEvent[]): EventGroup[] {
  const m = new Map<string, EventGroup>();
  for (const e of events) {
    const sub = e.type === "management" ? e.resource ?? "-" : e.subtype ?? "-";
    const key = `${e.type}|${sub}|${e.action ?? "-"}`;
    const g = m.get(key) ?? { key, label: `${e.type} · ${sub} · ${e.action ?? "-"}`, count: 0, failures: 0 };
    g.count += 1;
    if (e.result === "failure") g.failures += 1;
    m.set(key, g);
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}
