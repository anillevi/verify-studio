/**
 * Runs the rule catalogue (rules.ts) over a tenant snapshot. Pure: the same
 * input always gives the same findings, so history and tests are reliable.
 */
import { POSTURE_RULES, RULES_VERIFIED_AT, type PosturePillar, type PostureRule, type PostureSeverity } from "@/lib/posture/rules";
import type { PostureFinding, PostureInput, PostureReport, RuleStatus } from "@/lib/posture/types";

const PENALTY: Record<PostureSeverity, number> = { critical: 25, high: 12, medium: 5, low: 2 };
const PILLAR_WEIGHT: Record<PosturePillar, number> = { nhi: 0.35, apps: 0.35, policies: 0.15, telemetry: 0.15, governance: 0.15 };
export const CRITICAL_CAP = 69;
const SEVERITY_RANK: Record<PostureSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

function skippedReason(rule: PostureRule, input: PostureInput): string | undefined {
  if (rule.pillar === "nhi" && !input.apiClientsAccessible) return "API clients couldn't be read (needs readAPIClients or manageAPIClients).";
  if (rule.pillar === "apps" && !input.appsAccessible) return "Applications couldn't be read.";
  if (rule.pillar === "policies" && !input.policies.accessible) return "Access policies couldn't be read (needs readAccessPolicies or manageAccessPolicies).";
  if (rule.pillar === "telemetry" && !input.events.accessible) return "Events couldn't be read (needs manageReports or readReports).";
  if (rule.feed) {
    const feed = input.feeds?.[rule.feed];
    if (!feed) return "Not collected in this scan.";
    if (!feed.accessible) return feed.reason ?? "Couldn't be read.";
  }
  return undefined;
}

export function gradeFor(score: number): PostureReport["grade"] {
  return score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 55 ? "D" : "F";
}

export function runPosture(input: PostureInput, rules: PostureRule[] = POSTURE_RULES, now = new Date()): PostureReport {
  const findings: PostureFinding[] = [];
  const statuses: RuleStatus[] = [];

  for (const rule of rules) {
    const skip = skippedReason(rule, input);
    const base = { ruleId: rule.id, version: rule.version, title: rule.title, pillar: rule.pillar, severity: rule.severity };
    if (skip) {
      statuses.push({ ...base, status: "skipped", hits: 0, skippedReason: skip });
      continue;
    }
    const hits = rule.evaluate(input);
    statuses.push({ ...base, status: hits.length ? "failed" : "passed", hits: hits.length });
    for (const h of hits) {
      findings.push({
        ...h,
        key: `${rule.id}:${h.resourceId}`,
        ruleId: rule.id,
        ruleVersion: rule.version,
        severity: rule.severity,
        pillar: rule.pillar,
        title: rule.title,
        rationale: rule.rationale,
        fix: rule.fix,
        consolePath: rule.consolePath,
        adminPath: rule.adminPath,
        sources: rule.sources,
        ...(rule.limits ? { limits: rule.limits } : {}),
        ...(rule.studioHref ? { studioHref: rule.studioHref } : {}),
      });
    }
  }
  findings.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.ruleId.localeCompare(b.ruleId) || a.resourceName.localeCompare(b.resourceName));

  // Pillar score: 100 minus penalties, floor 0; null when no rule in the pillar could run.
  const pillarScores = {} as Record<PosturePillar, number | null>;
  for (const pillar of Object.keys(PILLAR_WEIGHT) as PosturePillar[]) {
    const ran = statuses.some((s) => s.pillar === pillar && s.status !== "skipped");
    const penalty = findings.filter((f) => f.pillar === pillar).reduce((n, f) => n + PENALTY[f.severity], 0);
    pillarScores[pillar] = ran ? Math.max(0, 100 - penalty) : null;
  }
  const scored = (Object.keys(PILLAR_WEIGHT) as PosturePillar[]).filter((p) => pillarScores[p] !== null);
  const weight = scored.reduce((n, p) => n + PILLAR_WEIGHT[p], 0);
  const weighted = weight ? Math.round(scored.reduce((n, p) => n + pillarScores[p]! * PILLAR_WEIGHT[p], 0) / weight) : 0;
  // One way to take over the tenant outweighs everything else being fine: cap below C.
  const score = findings.some((f) => f.severity === "critical") ? Math.min(weighted, CRITICAL_CAP) : weighted;

  const counts = { critical: 0, high: 0, medium: 0, low: 0, passedRules: 0, skippedRules: 0 };
  for (const f of findings) counts[f.severity]++;
  counts.passedRules = statuses.filter((s) => s.status === "passed").length;
  counts.skippedRules = statuses.filter((s) => s.status === "skipped").length;

  const byClient = new Map<string, PostureFinding[]>();
  for (const f of findings) if (f.resourceType === "API Client") byClient.set(f.resourceId, [...(byClient.get(f.resourceId) ?? []), f]);
  const apiClients = input.apiClients
    .map((c) => {
      const mine = byClient.get(c.id) ?? [];
      const worst = mine.reduce<PostureSeverity | null>((w, f) => (!w || SEVERITY_RANK[f.severity] < SEVERITY_RANK[w] ? f.severity : w), null);
      return { ...c, risk: worst ?? ("low" as const), findings: mine.map((f) => f.ruleId) };
    })
    .sort((a, b) => SEVERITY_RANK[a.risk] - SEVERITY_RANK[b.risk] || a.clientName.localeCompare(b.clientName));

  return {
    scannedAt: now.toISOString(),
    rulesVerifiedAt: RULES_VERIFIED_AT,
    tenantLabel: input.tenantLabel,
    tenantUrl: input.tenantUrl,
    environment: input.environment,
    isDemo: input.isDemo,
    score,
    grade: gradeFor(score),
    pillarScores,
    counts,
    inventory: {
      apps: input.apps.length,
      apiClients: input.apiClients.length,
      apiClientsTotal: Math.max(input.apiClientsTotal ?? 0, input.apiClients.length),
      riskyApiClients: apiClients.filter((c) => c.risk === "critical" || c.risk === "high").length,
      policies: input.policies.total,
      customPolicies: input.policies.custom,
      events: input.events.total,
      failedEvents: input.events.failures,
    },
    findings,
    rules: statuses,
    apiClients,
  };
}

export function postureMarkdown(r: PostureReport): string {
  const lines = [
    `# IBM Verify posture report`,
    ``,
    `- Tenant: ${r.tenantLabel} (${r.tenantUrl})`,
    `- Scanned: ${r.scannedAt} · rules checked against IBM docs on ${r.rulesVerifiedAt}`,
    `- Score: ${r.score}/100 (grade ${r.grade})`,
    `- Findings: ${r.counts.critical} critical, ${r.counts.high} high, ${r.counts.medium} medium, ${r.counts.low} low · ${r.counts.passedRules} rules passed, ${r.counts.skippedRules} skipped`,
    ``,
  ];
  for (const f of r.findings) {
    lines.push(
      `## [${f.severity}] ${f.ruleId} v${f.ruleVersion}: ${f.title}`,
      `- Resource: ${f.resourceName} (${f.resourceType})`,
      `- Found: ${f.detail}`,
      `- Why: ${f.rationale}`,
      `- Fix: ${f.fix}`,
      `- Where: ${f.consolePath}`,
      ...f.sources.map((s) => `- Source: [${s.label}](${s.url})`),
      ``
    );
  }
  const skipped = r.rules.filter((s) => s.status === "skipped");
  if (skipped.length) {
    lines.push(`## Not checked`, ...skipped.map((s) => `- ${s.ruleId}: ${s.skippedReason}`), ``);
  }
  return lines.join("\n");
}
