/** Copyable outputs: a sanitized cURL per hop and an incident brief. */
import type { HarAuthHop, HarAutopsyReport } from "@/lib/har/types";
import { VERIFY_DOMAIN_LABELS } from "@/lib/har/types";

export function buildHopSanitizedCurl(hop: HarAuthHop): string {
  const lines: string[] = [`curl -i -X ${hop.method} "${hop.url}"`];
  lines.push(`  -H "Accept: application/json"`);
  if ("authorization" in hop.requestHeaders) {
    lines.push(`  -H "Authorization: Bearer $VERIFY_TOKEN"`);
  }
  const ct = hop.requestHeaders["content-type"];
  if (ct) {
    lines.push(`  -H "Content-Type: ${ct}"`);
  }
  if (hop.requestBodyPreview && hop.method !== "GET" && hop.method !== "HEAD") {
    const escaped = hop.requestBodyPreview.replace(/'/g, `'\\''`);
    lines.push(`  -d '${escaped}'`);
  }
  return lines.join(" \\\n");
}

/**
 * Generates a copy-pasteable Markdown triage brief for Jira, Slack, or IBM Support escalation.
 */
export function buildIncidentBriefMarkdown(
  report: HarAutopsyReport,
  correlatedServerEvents?: Array<{
    confidence: string;
    reasons: string[];
    event: {
      id: string;
      timestampIso: string;
      type: string;
      subtype?: string;
      result: string;
      username?: string;
      cause?: string;
      correlationId?: string;
      ip?: string;
      location?: string;
    };
  }>
): string {
  const failingHops = report.hops.filter((h) => h.isError);
  const domains = report.scenario.domainsObserved
    .map((d) => VERIFY_DOMAIN_LABELS[d])
    .join(", ");

  const lines: string[] = [
    `## IBM Verify HAR Autopsy Brief`,
    `- **HAR File:** \`${report.filename}\``,
    `- **Verify Host:** \`${report.scenario.verifyHost ?? "unknown"}\``,
    `- **Domains Observed:** ${domains || "None"}`,
    `- **Requests Analyzed:** ${report.totalEntries} total → ${report.hops.length} Verify hops (${report.filteredNoiseCount} static assets filtered${report.scenario.collapsedPollsCount ? `, ${report.scenario.collapsedPollsCount} polls collapsed` : ""})`,
  ];

  if (report.scenario.clientId) {
    lines.push(`- **Client ID:** \`${report.scenario.clientId}\``);
  }
  if (report.scenario.redirectUri) {
    lines.push(`- **Redirect URI:** \`${report.scenario.redirectUri}\``);
  }

  lines.push("", "### Key Findings");
  for (const d of report.diagnostics) {
    lines.push(
      `- **[${d.severity.toUpperCase()}] ${d.title}:** ${d.explanation}${d.fix ? ` *Fix:* ${d.fix}` : ""}`
    );
  }

  if (failingHops.length > 0) {
    lines.push("", "### Failing Hops");
    for (const h of failingHops) {
      lines.push(
        `- **Hop #${h.index}** \`${h.method} ${h.path}\` → HTTP **${h.status}** (${h.durationMs} ms)${h.verifyMessageId ? ` · \`${h.verifyMessageId}\`` : ""}${h.correlationId ? ` · Correlation ID: \`${h.correlationId}\`` : ""}`
      );
    }
  }

  if (correlatedServerEvents && correlatedServerEvents.length > 0) {
    const matched = correlatedServerEvents.filter((c) => c.confidence !== "context").slice(0, 6);
    if (matched.length > 0) {
      lines.push("", "### Correlated IBM Verify Server Audit Events (`/v1.0/events`)");
      for (const c of matched) {
        const e = c.event;
        lines.push(
          `- **[${c.confidence.toUpperCase()}]** \`${e.type}${e.subtype ? `/${e.subtype}` : ""}\` (${e.result}) at \`${e.timestampIso}\` · Event ID: \`${e.id}\`${e.username ? ` · User: \`${e.username}\`` : ""}${e.location ? ` · ${e.location}` : ""}${e.cause ? ` — ${e.cause}` : ""}`
        );
      }
    }
  }

  if (report.scenario.correlationIds.length > 0) {
    lines.push("", "### Correlation IDs (for IBM Support Escalation)");
    for (const c of report.scenario.correlationIds) {
      lines.push(`- Hop #${c.hopIndex} (\`${c.endpoint}\`, HTTP ${c.status}): \`${c.id}\``);
    }
  }

  return lines.join("\n");
}

/**
 * Strips all sensitive cookies, authorization headers, secrets, passwords, OTPs,
 * FIDO2 payloads, and tokens from a HAR JSON object so engineers can share it safely.
 */
