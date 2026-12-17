/**
 * Theme Studio server helpers. Documented endpoints (Verify API "Customization - Themes"):
 *   GET    /v1.0/branding/themes                              list (readTemplates or manageTemplates)
 *   GET    /v1.0/branding/themes/{themeId}?customized_only=…  whole package as .zip
 *   GET    /v1.0/branding/themes/{themeId}/{templatePath}     one file
 *   PUT    /v1.0/branding/themes/{themeId}/{templatePath}     one file, multipart field "file" (manageTemplates; 204)
 * IBM (managing templates guide): uploaded templates are "immediately live in production".
 * themeId "master" is IBM's
 * original package (read-only).
 *
 * Live saves (user's decision, 2026-12-17): one file at a time, only with a Safe Mode
 * unlock, only when the server's own lint of the result has no critical or high
 * findings, after the previous version is kept as a backup. Every attempt is audited.
 */
import fs from "node:fs";
import path from "node:path";
import { lintTheme, type ThemeFinding } from "@/lib/themes/engine";
import { MASTER_INDEX, singleFile, templateKey } from "@/lib/themes/package";

export const THEMES_PATH = "/v1.0/branding/themes";
const BOUNDARY = "----VerifyStudioTheme";
export const MAX_TEMPLATE_BYTES = 512 * 1024;

export const themeFilePath = (themeId: string, templatePath: string) =>
  `${THEMES_PATH}/${encodeURIComponent(themeId)}/${templatePath.split("/").map(encodeURIComponent).join("/")}`;

/** A templatePath the tenant knows: relative, no traversal, and in IBM's master list. */
export function checkTemplatePath(p: string): string | null {
  if (!p || p.startsWith("/") || p.split("/").some((s) => s === ".." || s === "." || s === "")) return "The template path must be relative, like common/page_components/default/page_style.css.";
  if (!(templateKey(p).key in MASTER_INDEX.templates)) return "That isn't a template path in IBM's master theme.";
  return null;
}

export function multipartFile(name: string, text: string): { body: string; contentType: string } {
  const type = name.endsWith(".css") ? "text/css" : name.endsWith(".properties") ? "text/plain" : "text/html";
  return {
    body: [`--${BOUNDARY}`, `Content-Disposition: form-data; name="file"; filename="${name}"`, `Content-Type: ${type}`, "", text, `--${BOUNDARY}--`, ""].join("\r\n"),
    contentType: `multipart/form-data; boundary=${BOUNDARY}`,
  };
}

/** The server's own check of the file to be saved. */
export function gateTemplate(templatePath: string, text: string): { ok: boolean; blocking: ThemeFinding[]; findings: ThemeFinding[] } {
  const r = lintTheme(singleFile(templatePath, text));
  const blocking = r.findings.filter((f) => f.severity === "critical" || f.severity === "high");
  return { ok: blocking.length === 0, blocking, findings: r.findings };
}

export interface ThemeAuditEntry {
  at: string;
  tenantId: string;
  themeId: string;
  templatePath: string;
  outcome: "saved" | "refused" | "failed";
  messageId?: string;
  bytes: number;
  /** Backup of the previous version (file name in .verify-workbench/theme-backups). */
  backup?: string;
  reason?: string;
}

const DIR = path.join(process.cwd(), ".verify-workbench");
const AUDIT = path.join(DIR, "theme-audit.jsonl");
const recent: ThemeAuditEntry[] = [];
const quiet = () => process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);

export function auditTheme(e: Omit<ThemeAuditEntry, "at">): ThemeAuditEntry {
  const entry = { at: new Date().toISOString(), ...e };
  recent.push(entry);
  if (recent.length > 200) recent.splice(0, recent.length - 200);
  if (!quiet()) {
    try {
      fs.mkdirSync(DIR, { recursive: true });
      fs.appendFileSync(AUDIT, JSON.stringify(entry) + "\n", { mode: 0o600 });
    } catch {
      /* kept in memory */
    }
  }
  return entry;
}

export function recentThemeAudit(tenantId: string): ThemeAuditEntry[] {
  return recent.filter((e) => e.tenantId === tenantId).slice(-50);
}

/** Keeps the version that's about to be replaced, so a bad change can be put back by hand. */
export function backupTemplate(tenantId: string, themeId: string, templatePath: string, previous: Uint8Array): string {
  const name = `${new Date().toISOString().replace(/[:.]/g, "-")}__${tenantId.slice(0, 8)}__${themeId}__${templatePath.replace(/\//g, "~")}`;
  if (!quiet()) {
    const dir = path.join(DIR, "theme-backups");
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, name), previous, { mode: 0o600 });
  }
  return name;
}
