import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { buildDemoAuditEvents } from "@/lib/server/demo-crypto";
import type { VerifyApiErrorPayload, VerifyAuditEvent } from "@/lib/types";

export const dynamic = "force-dynamic";

function normalizeVerifyEvent(raw: Record<string, unknown>, idx: number): VerifyAuditEvent {
  const data = (raw.data as Record<string, unknown> | undefined) ?? {};
  const geo = (raw.geoip as Record<string, unknown> | undefined) ?? {};

  const timeNum = Number(raw.time ?? Date.now());
  const timeMs = Number.isFinite(timeNum) ? timeNum : Date.now();

  const rawResult = String(data.result ?? data.status ?? raw.result ?? "").toLowerCase();
  const result: VerifyAuditEvent["result"] =
    rawResult.includes("fail") || rawResult.includes("deny") || rawResult.includes("error")
      ? "failure"
      : rawResult.includes("succ") || rawResult.includes("allow")
        ? "success"
        : "info";

  const str = (...vals: unknown[]): string | undefined => {
    for (const v of vals) {
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return undefined;
  };

  const city = str(geo.city_name);
  const country = str(geo.country_iso_code, geo.country_name);
  const location = city && country ? `${city}, ${country}` : country || city;

  return {
    id: str(raw.id, raw._id) ?? `evt-${idx}`,
    timeMs,
    timestampIso: new Date(timeMs).toISOString(),
    type: str(raw.type, raw.event_type) ?? "unknown",
    subtype: str(raw.subtype, data.action, data.subtype),
    result,
    username: str(
      data.username,
      data.performedby_username,
      data.target_username,
      data.subject
    ),
    applicationName: str(data.applicationname, data.app_name),
    applicationId: str(data.applicationid, data.app_id),
    clientId: str(data.clientid, data.client_id, data.oauth_client_id),
    correlationId: str(
      data.correlationid,
      data.correlationId,
      data.transactionId,
      data.csid,
      raw.correlationid
    ),
    cause: str(data.cause, data.reason, data.messageDescription, data.detail, data.error),
    ip: str(geo.ip, data.origin, data.ip),
    location,
    rawData: data,
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const isDemo = searchParams.get("demoMode") === "true" || tenantId === "__demo__";
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const sizeParam = searchParams.get("size") || "100";
  const eventType = searchParams.get("eventType");

  const nowMs = Date.now();
  const toMs = toParam && Number.isFinite(Number(toParam)) ? Number(toParam) : nowMs;
  const fromMs =
    fromParam && Number.isFinite(Number(fromParam))
      ? Number(fromParam)
      : toMs - 24 * 60 * 60 * 1000;

  if (isDemo) {
    // Anchor demo events around the middle of the requested window (or now) so correlation works cleanly
    const anchorMs = fromParam && toParam ? Math.round((fromMs + toMs) / 2) : nowMs;
    const allDemo = buildDemoAuditEvents(anchorMs);
    const filtered = eventType
      ? allDemo.filter((e) =>
          eventType
            .split(",")
            .map((t) => t.trim().toLowerCase())
            .includes(e.type.toLowerCase())
        )
      : allDemo;

    return NextResponse.json(
      {
        events: filtered,
        totalEvents: filtered.length,
        fromMs,
        toMs,
        isDemo: true,
      },
      { headers: { "x-verify-upstream": "GET /v1.0/events (demo)" } }
    );
  }

  if (!tenantId) {
    return NextResponse.json(
      {
        messageId: "MISSING_TENANT",
        messageDescription: "Select a Verify tenant or enable Demo Mode to query audit events.",
      },
      { status: 400 }
    );
  }

  const qs = new URLSearchParams({
    from: String(Math.floor(fromMs)),
    to: String(Math.floor(toMs)),
    size: String(Math.min(250, Math.max(10, Number(sizeParam) || 100))),
    sort_order: "desc",
  });
  if (eventType && eventType.trim()) {
    qs.set("event_type", eventType.trim());
  }

  const apiPath = `/v1.0/events?${qs.toString()}`;

  try {
    const { data, headers } = await verifyApiRequest<Record<string, unknown>>(tenantId, apiPath);

    const responseObj = (data?.response as Record<string, unknown> | undefined) ?? data;
    const eventsContainer =
      (responseObj?.events as Record<string, unknown> | undefined) ?? {};
    const rawList = Array.isArray(eventsContainer.events)
      ? (eventsContainer.events as Record<string, unknown>[])
      : Array.isArray(responseObj?.events)
        ? (responseObj.events as Record<string, unknown>[])
        : [];

    const searchAfter = eventsContainer.search_after as Record<string, unknown> | undefined;
    const totalEvents =
      typeof searchAfter?.total_events === "number"
        ? searchAfter.total_events
        : rawList.length;

    const events = rawList.map((raw, idx) => normalizeVerifyEvent(raw, idx));

    return NextResponse.json(
      {
        events,
        totalEvents,
        fromMs,
        toMs,
        isDemo: false,
      },
      { headers: buildVerifyProxyResponseHeaders("GET /v1.0/events", headers) }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    const isForbidden = apiErr?.status === 403;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? (isForbidden ? "MISSING_READ_REPORTS" : "VERIFY_EVENTS_ERROR"),
        messageDescription: isForbidden
          ? `IBM Verify returned HTTP 403 on GET /v1.0/events. Enable the "Read reports" (readReports) entitlement on your API Client in Security -> API Access.`
          : apiErr?.messageDescription ?? "Failed to query IBM Security Verify audit events.",
        raw: apiErr?.raw,
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders("GET /v1.0/events", apiErr?.upstreamHeaders),
      }
    );
  }
}
