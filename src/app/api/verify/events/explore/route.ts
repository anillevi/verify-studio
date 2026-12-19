import { NextResponse } from "next/server";
import { getOpenSession, recordLiveAnswer, recordLiveEvidence } from "@/lib/server/learning/session";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { EVENT_TYPES, parseQuotedList } from "@/lib/events/catalog";
import { explainEvent, groupEvents, type EventGroup, type ExplainedEvent } from "@/lib/events/explain";
import { buildEventQuery, describeCall, MAX_SIZE } from "@/lib/events/query";
import { getSandboxState } from "@/lib/server/sandbox/state";
import { ACTOR_OPTIONS, CHANGE_OPTIONS } from "@/lib/server/sandbox/events-lab";

export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;
type Err = { status?: number; messageId?: string; messageDescription?: string };

export interface EventsExplorerPayload {
  sandbox: boolean;
  call: string;
  events: ExplainedEvent[];
  groups: EventGroup[];
  total: number;
  /** For the next page: IBM's search_after time and id. */
  next?: { time: string; id: string };
  warnings: string[];
}

const KNOWN_TYPES = new Set(EVENT_TYPES.map((t) => t.id));

/**
 * GET /api/verify/events/explore: GET /v1.0/events (readReports or manageReports) with IBM's
 * filters; each event comes back explained, with tokens, hashes, session ids and SAML assertions
 * removed on the server.
 * Params: types, resources (comma lists), filterKey, filterValues, hours (1-720), size, order,
 * afterTime + afterId.
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const tenantId = resolveTenantIdFromSearch(sp);
  const types = parseQuotedList(sp.get("types")).filter((t) => KNOWN_TYPES.has(t));
  const resources = parseQuotedList(sp.get("resources"));
  const hours = Math.min(720, Math.max(1, Number(sp.get("hours")) || 24));
  const toMs = Date.now();
  const { qs, warnings } = buildEventQuery({
    types,
    resources,
    filterKey: sp.get("filterKey") ?? undefined,
    filterValues: parseQuotedList(sp.get("filterValues")),
    fromMs: toMs - hours * 3_600_000,
    toMs,
    size: Math.min(MAX_SIZE, Number(sp.get("size")) || 200),
    sortOrder: sp.get("order") === "asc" ? "asc" : "desc",
    afterTime: sp.get("afterTime") ?? undefined,
    afterId: sp.get("afterId") ?? undefined,
  });
  try {
    const { data } = await verifyApiRequest<Json>(tenantId, `/v1.0/events?${qs}`);
    const container = (((data.response as Json | undefined) ?? data).events ?? {}) as Json;
    const raw = (Array.isArray(container.events) ? container.events : []) as Json[];
    const sa = (container.search_after ?? {}) as Json;
    const events = raw.map((e, i) => explainEvent(e, i));
    if (!isSandboxTenantId(tenantId)) recordLiveEvidence(tenantId, "events-types", types.length ? [...types].sort().join(",") : "default");
    const body: EventsExplorerPayload = {
      sandbox: isSandboxTenantId(tenantId),
      call: describeCall(qs),
      events,
      groups: groupEvents(events),
      total: typeof sa.total_events === "number" ? sa.total_events : events.length,
      next: sa.time && sa.id && events.length > 0 ? { time: String(sa.time), id: String(sa.id) } : undefined,
      warnings,
    };
    return NextResponse.json(body);
  } catch (e) {
    const x = e as Err;
    return NextResponse.json(
      {
        messageId: x.messageId ?? "VS_EVENTS_ERROR",
        messageDescription: x.status === 403 ? 'Verify returned 403 on GET /v1.0/events. The API client needs "Read reports" (readReports).' : x.messageDescription ?? "Couldn't read events.",
      },
      { status: x.status ?? 502 }
    );
  }
}

/**
 * POST /api/verify/events/explore { actor, change }: record the lab answer. Practice tenant:
 * on the practice state. Live tenant: only while a live "who-removed-access" run is open,
 * as evidence on that session.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Json | null;
  if (!body) return NextResponse.json({ messageId: "VS_EVENTS_BAD_REQUEST", messageDescription: "Send a JSON body." }, { status: 400 });
  const tenantId = resolveTenantId(body);
  const live = !isSandboxTenantId(tenantId);
  if (live && !getOpenSession("lab-who-removed-access", tenantId)) {
    return NextResponse.json({ messageId: "VS_EVENTS_PRACTICE_ONLY", messageDescription: "Lab answers are recorded on the practice tenant, or during a live run of the lab." }, { status: 403 });
  }
  const okActor = ACTOR_OPTIONS.some((o) => o.id === body.actor);
  const okChange = CHANGE_OPTIONS.some((o) => o.id === body.change);
  if (!okActor || !okChange) return NextResponse.json({ messageId: "VS_EVENTS_BAD_REQUEST", messageDescription: "Pick who made the change and what changed." }, { status: 400 });
  if (live) {
    recordLiveAnswer(tenantId, "events-lab", "actor", String(body.actor));
    recordLiveAnswer(tenantId, "events-lab", "change", String(body.change));
    return NextResponse.json({ ok: true });
  }
  getSandboxState().eventsLab.answers = { actor: String(body.actor), change: String(body.change) };
  return NextResponse.json({ ok: true });
}
