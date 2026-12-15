import type { HarAuthHop, HarAutopsyReport } from "@/lib/har-analyzer";
import type { VerifyAuditEvent } from "@/lib/types";

export interface CorrelatedVerifyEvent {
  event: VerifyAuditEvent;
  score: number;
  confidence: "exact" | "strong" | "nearby" | "context";
  reasons: string[];
  matchedHopIndex?: number;
  deltaMs?: number;
}

export type StitchedTimelineItem =
  | {
      kind: "har-hop";
      id: string;
      timeMs: number;
      hop: HarAuthHop;
    }
  | {
      kind: "verify-event";
      id: string;
      timeMs: number;
      correlated: CorrelatedVerifyEvent;
    };

export interface HarEventCorrelationSummary {
  harWindowFromMs: number;
  harWindowToMs: number;
  fetchedCount: number;
  correlated: CorrelatedVerifyEvent[];
  stitched: StitchedTimelineItem[];
}

export function computeHarTimeWindow(
  report: HarAutopsyReport,
  paddingMinutes = 2
): { fromMs: number; toMs: number } {
  const times = report.hops
    .map((h) => Date.parse(h.startedDateTime))
    .filter((t) => Number.isFinite(t));

  if (times.length === 0) {
    const now = Date.now();
    return { fromMs: now - paddingMinutes * 60_000, toMs: now + paddingMinutes * 60_000 };
  }

  const minMs = Math.min(...times);
  const maxMs = Math.max(...times);
  const padMs = paddingMinutes * 60_000;
  return { fromMs: minMs - padMs, toMs: maxMs + padMs };
}

function extractHarUsernames(report: HarAutopsyReport): Set<string> {
  const users = new Set<string>();
  for (const hop of report.hops) {
    for (const [k, v] of Object.entries(hop.params)) {
      if (/^(username|userName|email|login_hint)$/i.test(k) && v.trim()) {
        users.add(v.trim().toLowerCase());
      }
    }
    if (hop.requestBodyPreview) {
      const m = hop.requestBodyPreview.match(/"userName"\s*:\s*"([^"]+)"/i);
      if (m?.[1]) users.add(m[1].toLowerCase());
    }
  }
  return users;
}

export function correlateHarWithVerifyEvents(
  report: HarAutopsyReport,
  events: VerifyAuditEvent[]
): HarEventCorrelationSummary {
  const { fromMs, toMs } = computeHarTimeWindow(report, 2);
  const harUsers = extractHarUsernames(report);
  const harCorrIds = new Map<string, number>();
  for (const c of report.scenario.correlationIds) {
    harCorrIds.set(c.id.toLowerCase(), c.hopIndex);
  }

  const hopTimes = report.hops.map((h) => ({
    hop: h,
    timeMs: Date.parse(h.startedDateTime) || Date.now(),
  }));

  const correlated: CorrelatedVerifyEvent[] = events.map((event) => {
    let score = 0;
    const reasons: string[] = [];
    let matchedHopIndex: number | undefined;
    let deltaMs: number | undefined;

    // 1. Exact Correlation ID match
    if (event.correlationId) {
      const hitHop = harCorrIds.get(event.correlationId.toLowerCase());
      if (hitHop !== undefined) {
        score += 100;
        matchedHopIndex = hitHop;
        reasons.push(`Exact Correlation ID match (Hop #${hitHop})`);
      }
    }

    // 2. Client ID match
    if (
      report.scenario.clientId &&
      event.clientId &&
      event.clientId.toLowerCase() === report.scenario.clientId.toLowerCase()
    ) {
      score += 45;
      reasons.push("Client ID match");
    }

    // 3. Username match
    if (event.username && harUsers.has(event.username.toLowerCase())) {
      score += 35;
      reasons.push(`Username match (${event.username})`);
    }

    // 4. SAML ACS URL match
    if (
      report.scenario.samlAcsUrl &&
      typeof event.rawData?.acs_url === "string" &&
      event.rawData.acs_url === report.scenario.samlAcsUrl
    ) {
      score += 45;
      reasons.push("SAML ACS URL match");
    }

    // 5. Closest HAR hop temporal proximity
    if (hopTimes.length > 0) {
      let bestDist = Infinity;
      let bestHop: HarAuthHop | null = null;
      let bestSignedDelta = 0;

      for (const ht of hopTimes) {
        const signed = event.timeMs - ht.timeMs;
        const dist = Math.abs(signed);
        if (dist < bestDist) {
          bestDist = dist;
          bestHop = ht.hop;
          bestSignedDelta = signed;
        }
      }

      if (bestHop) {
        if (matchedHopIndex === undefined && bestDist <= 120_000) {
          matchedHopIndex = bestHop.index;
        }
        deltaMs = bestSignedDelta;

        if (bestDist <= 15_000) {
          score += 25;
          reasons.push(
            `Within ${Math.round(bestDist / 1000)}s of Hop #${bestHop.index}`
          );
        } else if (bestDist <= 120_000) {
          score += 15;
          reasons.push(`Within 2m of Hop #${bestHop.index}`);
        }

        // Failure alignment bonus
        if (event.result === "failure" && bestHop.isError) {
          score += 15;
          reasons.push("Aligned failure status");
        }
      }
    }

    const confidence: CorrelatedVerifyEvent["confidence"] =
      score >= 100
        ? "exact"
        : score >= 45
          ? "strong"
          : score >= 20
            ? "nearby"
            : "context";

    return {
      event,
      score,
      confidence,
      reasons: reasons.length > 0 ? reasons : ["Tenant audit event in queried time window"],
      matchedHopIndex,
      deltaMs,
    };
  });

  correlated.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.event.timeMs - a.event.timeMs;
  });

  // Build stitched chronological Client ↔ Server timeline (include HAR hops + matched/top server events)
  const stitchedEvents = correlated.filter((c) => c.confidence !== "context").slice(0, 20);
  const stitched: StitchedTimelineItem[] = [
    ...hopTimes.map((ht) => ({
      kind: "har-hop" as const,
      id: ht.hop.id,
      timeMs: ht.timeMs,
      hop: ht.hop,
    })),
    ...stitchedEvents.map((c) => ({
      kind: "verify-event" as const,
      id: `stitched-${c.event.id}`,
      timeMs: c.event.timeMs,
      correlated: c,
    })),
  ].sort((a, b) => a.timeMs - b.timeMs);

  return {
    harWindowFromMs: fromMs,
    harWindowToMs: toMs,
    fetchedCount: events.length,
    correlated,
    stitched,
  };
}
