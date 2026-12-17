"use client";

import { useRef } from "react";
import { Download, FileArchive, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { useTheme } from "@/components/themes/use-theme-state";
import { ThemeFindings } from "@/components/themes/theme-findings";
import { reportMarkdown } from "@/lib/themes/engine";

export function ThemePackageLinter() {
  const s = useTheme();
  const input = useRef<HTMLInputElement>(null);
  const onFile = async (f: File | undefined) => {
    if (f) await s.lintZip(f.name, new Uint8Array(await f.arrayBuffer()));
  };
  const copy = () => s.pkg && void navigator.clipboard?.writeText(reportMarkdown(s.pkg.name, s.pkg.report));
  return (
    <section aria-labelledby="th-pkg-h" className="space-y-3">
      <h2 id="th-pkg-h" className="text-lg font-semibold flex items-center gap-1.5">
        3 · Lint a whole package <ConceptPopover term="verify_theme_zip" />
      </h2>
      <p className="text-sm text-muted-foreground max-w-3xl">
        Check a theme zip before you register it with <code>POST /v1.0/branding/themes</code>, or check what&apos;s on the tenant now. The zip is read in
        your browser and never uploaded. Rules compare each file with IBM&apos;s master theme, so IBM&apos;s own content raises nothing.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => input.current?.click()} data-testid="th-pkg-open">
          <Upload className="h-4 w-4 mr-1" /> Open a .zip
        </Button>
        <input ref={input} type="file" accept=".zip,application/zip" className="sr-only" aria-label="Theme zip file" data-testid="th-pkg-input" onChange={(e) => void onFile(e.target.files?.[0])} />
        <Button variant="outline" size="sm" onClick={() => void s.lintDownloaded(true)} disabled={!!s.busy} data-testid="th-pkg-custom">
          {s.busy === "package" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />} Lint {s.themeId}&apos;s customised files
        </Button>
        <Button variant="outline" size="sm" onClick={() => void s.lintDownloaded(false)} disabled={!!s.busy} data-testid="th-pkg-full">
          <FileArchive className="h-4 w-4 mr-1" /> Lint the whole {s.themeId} package
        </Button>
      </div>
      {s.pkgError && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400" data-testid="th-pkg-error">
          {s.pkgError}
        </p>
      )}
      {s.pkg && (
        <div className="space-y-2" data-testid="th-pkg-report">
          <p className="text-sm">
            <span className="font-medium">{s.pkg.name}</span>: {s.pkg.report.files} files, {s.pkg.report.locales.length} locales, score{" "}
            <span className="font-semibold">{s.pkg.report.score}/100</span>,{" "}
            {s.pkg.report.ready ? "no critical or high findings" : "fix the critical and high findings before you upload"}.{" "}
            <button type="button" className="text-primary underline" onClick={copy}>
              Copy report
            </button>
          </p>
          <ThemeFindings findings={s.pkg.report.findings.slice(0, 60)} title={`${s.pkg.report.findings.length} findings`} testId="th-pkg-findings" empty="No findings." />
        </div>
      )}
    </section>
  );
}

const STEPS = [
  ["Download", "GET /v1.0/branding/themes/master (IBM's original) or …/default (yours). Add ?customized_only=true for just your changes."],
  ["Change", "Edit the smallest file: page_style.css for colours, page_header.html for the logo, labels for text. Keep @PLACEHOLDERS@ and IBM's scripts."],
  ["Register", "zip -r theme.zip templates, then POST /v1.0/branding/themes with files and configuration {\"name\",\"description\"}."],
  ["Test", "Open /idaas/mtfim/sps/idaas/login?runtime=true&themeId={id}: no app sees it yet."],
  ["Assign", "Application → General → Theme. The default theme covers pages not tied to an app."],
  ["Maintain", "PUT one file (…/{themeId}/{templatePath}); DELETE it to go back to IBM's version. A theme an app uses can't be deleted (405)."],
] as const;

export function ThemeLifecycle() {
  return (
    <section aria-labelledby="th-life-h" className="space-y-2">
      <h2 id="th-life-h" className="text-lg font-semibold flex items-center gap-1.5">
        The branding lifecycle <ConceptPopover term="verify_theme_lifecycle" />
      </h2>
      <ol className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
        {STEPS.map(([t, d], i) => (
          <li key={t} className="rounded-md border p-2">
            <p className="font-medium">
              {i + 1}. {t}
            </p>
            <p className="text-muted-foreground text-xs mt-0.5">{d}</p>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        There&apos;s no theme editor in the admin console (IBM: &quot;you must use REST calls&quot;). Needs readTemplates to read and manageTemplates to change.
      </p>
    </section>
  );
}
