"use client";

/**
 * Theme Studio (Phase 5.2): change one theme file the way IBM documents, see
 * what the Theme Linter finds against IBM's master copy, preview it under a strict CSP,
 * and lint whole packages offline. Live saves are gated server-side.
 */
import { Brush } from "lucide-react";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { ThemeContext, useThemeState } from "@/components/themes/use-theme-state";
import { ThemeCheck, ThemeEditor } from "@/components/themes/theme-editor";
import { ThemeLifecycle, ThemePackageLinter } from "@/components/themes/theme-package";

export function ThemeStudioWorkbench() {
  const state = useThemeState();
  return (
    <ThemeContext.Provider value={state}>
      <div className="space-y-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <Brush className="h-4 w-4" /> Branding · {state.tenantLabel}
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">Theme Studio</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Brand the sign-in, MFA and e-mail pages Verify serves. Edit one file at a time, check it against IBM&apos;s master copy and WCAG, and test it by theme
            ID before an app uses it.
          </p>
        </div>
        <GuidedCallout title="How themes work">
          A theme is a zip of <code>templates/</code> <ConceptPopover term="verify_theme_zip" />. Pages use <code>@PLACEHOLDERS@</code> the tenant fills in and{" "}
          <code>$LABELS$</code> from the labels file. For colours, IBM&apos;s guide edits one file:{" "}
          <code>common/page_components/default/page_style.css</code>. Every theme file you save is live straight away
          <ConceptPopover term="verify_theme_lifecycle" />, and sign-in buttons need 4.5:1 contrast <ConceptPopover term="wcag_contrast_aa" />.
        </GuidedCallout>
        <ThemeEditor />
        <ThemeCheck />
        <ThemePackageLinter />
        <ThemeLifecycle />
      </div>
    </ThemeContext.Provider>
  );
}
