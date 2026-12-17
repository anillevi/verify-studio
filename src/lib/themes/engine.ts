/** Runs the theme rules and scores a package (critical caps at 69, like Posture). */
import { THEME_RULES, type ThemeRule, type ThemeSeverity } from "./rules";
import type { ThemePackage } from "./package";

export interface ThemeFinding {
  ruleId: string;
  title: string;
  severity: ThemeSeverity;
  category: ThemeRule["category"];
  path?: string;
  detail: string;
  fix: string;
}

export interface ThemeReport {
  findings: ThemeFinding[];
  score: number;
  files: number;
  changedTemplates: number;
  locales: string[];
  /** Ready to upload: no critical or high findings. */
  ready: boolean;
}

const WEIGHT: Record<ThemeSeverity, number> = { critical: 30, high: 15, medium: 5, low: 2 };

export function lintTheme(p: ThemePackage): ThemeReport {
  const findings: ThemeFinding[] = [];
  for (const r of THEME_RULES) {
    for (const h of r.check(p)) {
      findings.push({ ruleId: r.id, title: r.title, severity: r.severity, category: r.category, path: h.path, detail: h.detail, fix: r.fix });
    }
  }
  const order: ThemeSeverity[] = ["critical", "high", "medium", "low"];
  findings.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity) || a.ruleId.localeCompare(b.ruleId));
  const seen = new Set<string>();
  let lost = 0;
  for (const f of findings) {
    const k = `${f.ruleId}`;
    lost += seen.has(k) ? Math.ceil(WEIGHT[f.severity] / 3) : WEIGHT[f.severity];
    seen.add(k);
  }
  let score = Math.max(0, 100 - lost);
  if (findings.some((f) => f.severity === "critical")) score = Math.min(score, 69);
  return {
    findings,
    score,
    files: p.files.length,
    changedTemplates: p.files.filter((f) => f.known).length,
    locales: p.locales,
    ready: !findings.some((f) => f.severity === "critical" || f.severity === "high"),
  };
}

export function reportMarkdown(name: string, r: ThemeReport): string {
  const lines = [`# Theme review: ${name}`, "", `Score ${r.score}/100 · ${r.files} files · ${r.findings.length} findings · ${r.ready ? "ready to upload" : "fix critical/high first"}`, ""];
  for (const f of r.findings) lines.push(`- **${f.severity.toUpperCase()} ${f.ruleId}** ${f.title}${f.path ? ` — \`${f.path}\`` : ""}: ${f.detail} Fix: ${f.fix}`);
  return lines.join("\n");
}
