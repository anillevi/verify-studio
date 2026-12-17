"use client";

import { useMemo, useState } from "react";
import { ExternalLink, GitCompare, Loader2, Palette, Save, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { EDITABLE_FILES, useTheme } from "@/components/themes/use-theme-state";
import { ThemeFindings } from "@/components/themes/theme-findings";
import { applyBrand, BRAND_PRESETS, buildPreviewDoc, PREVIEW_CSP, type BrandTokens } from "@/lib/theme-studio";
import { blockBackground, contrastRatio, cssBlocks } from "@/lib/themes/contrast";
import { STYLE_FILE } from "@/lib/themes/package";
import { MASTER_LOGIN as SAMPLE_LOGIN } from "@/lib/themes/sample-pages";

const field = "rounded-md border border-input bg-background px-2 py-1.5 text-sm";

export function ThemeEditor() {
  const s = useTheme();
  const isCss = s.path.endsWith(".css");
  return (
    <section aria-labelledby="th-editor-h" className="space-y-3">
      <h2 id="th-editor-h" className="text-lg font-semibold">
        1 · Edit one file
      </h2>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Theme</span>
          <select className={field} value={s.themeId} onChange={(e) => s.setThemeId(e.target.value)} data-testid="th-theme">
            {s.themes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.id !== t.name ? ` (${t.id})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">File</span>
          <select className={field} value={s.path} onChange={(e) => s.setPath(e.target.value)} data-testid="th-file">
            {EDITABLE_FILES.map((f) => (
              <option key={f.path} value={f.path}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <Button variant="outline" size="sm" onClick={() => void s.compareMaster()} disabled={!!s.busy} data-testid="th-compare">
          <GitCompare className="h-4 w-4 mr-1" /> Compare with master
        </Button>
        <Button size="sm" onClick={() => void s.save()} disabled={!!s.busy || !s.dirty} data-testid="th-save" className="bg-emerald-700 hover:bg-emerald-800 text-white">
          {s.busy === "save" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
          {!s.sandbox && s.safeMode ? "Unlock to save" : "Save file"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground font-mono break-all" data-testid="th-api-path">
        PUT /v1.0/branding/themes/{s.themeId}/{s.path}
      </p>
      {!s.sandbox && (
        <p className="text-xs flex items-start gap-1.5 text-amber-800 dark:text-amber-300">
          <ShieldAlert className="h-4 w-4 shrink-0" /> {s.tenantLabel} is a live tenant. IBM: templates are &quot;immediately live in production&quot;. Saving
          needs a Safe Mode unlock, is refused while the file has critical or high findings, and keeps the previous version as a backup.
        </p>
      )}
      {isCss && <BrandHelper />}
      <label className="block">
        <span className="sr-only">File contents</span>
        <Textarea
          value={s.text}
          onChange={(e) => s.setText(e.target.value)}
          spellCheck={false}
          className="font-mono text-xs min-h-[260px]"
          data-testid="th-text"
        />
      </label>
      {s.error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400" data-testid="th-error">
          {s.error}
        </p>
      )}
      {s.saved && (
        <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5" data-testid="th-saved">
          <ShieldCheck className="h-4 w-4" /> {s.saved}
        </p>
      )}
      {s.blocked.length > 0 && <ThemeFindings findings={s.blocked} title="Why the server refused the save" testId="th-blocked" />}
      {s.master !== null && <MasterDiff />}
    </section>
  );
}

function BrandHelper() {
  const s = useTheme();
  const [t, setT] = useState<BrandTokens>(BRAND_PRESETS[0].tokens);
  const ratio = contrastRatio(t.primaryText, t.primary);
  const set = (k: keyof BrandTokens, v: string) => setT((cur) => ({ ...cur, [k]: k === "radiusPx" ? Number(v) || 0 : v }));
  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium flex items-center gap-1.5">
        <Palette className="h-4 w-4" /> Brand helper (writes a block for the selectors in IBM&apos;s stylesheet guide)
      </summary>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Preset</span>
          <select className={field} onChange={(e) => setT(BRAND_PRESETS.find((p) => p.id === e.target.value)!.tokens)}>
            {BRAND_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {(["primary", "primaryText", "link", "pageBg", "text"] as const).map((k) => (
          <label key={k} className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{k}</span>
            <input type="color" value={t[k]} onChange={(e) => set(k, e.target.value)} className="h-8 w-14" />
          </label>
        ))}
        <span className={ratio !== null && ratio >= 4.5 ? "text-emerald-800 dark:text-emerald-300" : "text-red-700 dark:text-red-400"} data-testid="th-brand-ratio">
          Button {ratio}:1 {ratio !== null && ratio >= 4.5 ? "passes AA" : "fails AA (needs 4.5:1)"} <ConceptPopover term="wcag_contrast_aa" />
        </span>
        <Button variant="outline" size="sm" onClick={() => s.setText(applyBrand(s.text, t))}>
          Insert into page_style.css
        </Button>
      </div>
    </details>
  );
}

function MasterDiff() {
  const s = useTheme();
  const diff = useMemo(() => {
    const mine = new Set(s.text.split("\n").map((l) => l.trim()).filter(Boolean));
    const theirs = new Set(s.master!.split("\n").map((l) => l.trim()).filter(Boolean));
    return { missing: [...theirs].filter((l) => !mine.has(l)), added: [...mine].filter((l) => !theirs.has(l)) };
  }, [s.text, s.master]);
  return (
    <div className="grid md:grid-cols-2 gap-3 text-xs" data-testid="th-diff">
      <div tabIndex={0} role="region" aria-label="Lines in IBM's master copy but not in yours" className="rounded-md border p-2 max-h-56 overflow-auto">
        <p className="font-medium mb-1">In IBM&apos;s master, not in yours ({diff.missing.length})</p>
        {diff.missing.map((l, i) => (
          <pre key={i} className="whitespace-pre-wrap text-red-800 dark:text-red-300">- {l}</pre>
        ))}
      </div>
      <div tabIndex={0} role="region" aria-label="Lines in yours but not in IBM's master copy" className="rounded-md border p-2 max-h-56 overflow-auto">
        <p className="font-medium mb-1">Yours only ({diff.added.length})</p>
        {diff.added.map((l, i) => (
          <pre key={i} className="whitespace-pre-wrap text-emerald-800 dark:text-emerald-300">+ {l}</pre>
        ))}
      </div>
    </div>
  );
}

export function ThemeCheck() {
  const s = useTheme();
  const pairs = useMemo(
    () =>
      s.path.endsWith(".css")
        ? cssBlocks(s.text).flatMap((b) => {
            const fg = b.decls.get("color");
            const bg = blockBackground(b);
            const r = fg && bg ? contrastRatio(fg, bg) : null;
            return r === null ? [] : [{ sel: b.selector, fg: fg!, bg: bg!, r }];
          })
        : [],
    [s.path, s.text]
  );
  const doc = useMemo(
    () =>
      s.path.endsWith(".html")
        ? buildPreviewDoc({ html: s.text, css: "", error: "Sample error message" })
        : buildPreviewDoc({ html: SAMPLE_LOGIN, css: s.path === STYLE_FILE ? s.text : "", error: "Sample error message" }),
    [s.path, s.text]
  );
  const runtime = s.tenantHost ? `${s.tenantHost.replace(/\/$/, "")}/idaas/mtfim/sps/idaas/login?runtime=true&themeId=${encodeURIComponent(s.themeId)}` : null;
  return (
    <section aria-labelledby="th-check-h" className="space-y-3">
      <h2 id="th-check-h" className="text-lg font-semibold">
        2 · Check before it goes live
      </h2>
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <ThemeFindings findings={s.report.findings} title={`Findings for this file · score ${s.report.score}/100`} testId="th-findings" empty="No findings: nothing here differs from IBM's master in a risky way." />
          {pairs.length > 0 && (
            <table className="w-full text-xs" data-testid="th-contrast">
              <caption className="text-left font-medium mb-1">Colour pairs in this file <ConceptPopover term="wcag_contrast_aa" /></caption>
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="font-normal">Selector</th>
                  <th className="font-normal">Colours</th>
                  <th className="font-normal">Ratio</th>
                </tr>
              </thead>
              <tbody>
                {pairs.map((p, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-1 font-mono">{p.sel.slice(0, 50)}</td>
                    <td>
                      <span className="inline-block px-1.5 rounded" style={{ color: p.fg, background: p.bg }}>
                        Aa
                      </span>{" "}
                      {p.fg} on {p.bg}
                    </td>
                    <td className={p.r >= 4.5 ? "text-emerald-800 dark:text-emerald-300" : "text-red-700 dark:text-red-400"}>
                      {p.r}:1 {p.r >= 4.5 ? "AA" : "fails"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="space-y-2">
          <iframe
            title="Offline preview of the sign-in page"
            sandbox=""
            srcDoc={doc}
            className="w-full h-[380px] rounded-md border bg-white"
            data-testid="th-preview"
          />
          <p className="text-xs text-muted-foreground">
            Offline sketch: IBM&apos;s stateless.css and scripts aren&apos;t loaded and placeholders use samples. Nothing in it can run or load: the frame is
            sandboxed and its policy is <code className="break-all">{PREVIEW_CSP}</code>.
          </p>
          {runtime ? (
            <a href={runtime} target="_blank" rel="noopener noreferrer" className="text-sm text-primary inline-flex items-center gap-1" data-testid="th-runtime">
              Open the real page with this theme <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <p className="text-xs text-muted-foreground">
              On a real tenant, test a theme before assigning it: <code>/idaas/mtfim/sps/idaas/login?runtime=true&amp;themeId=…</code>{" "}
              <ConceptPopover term="verify_theme_lifecycle" />
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
