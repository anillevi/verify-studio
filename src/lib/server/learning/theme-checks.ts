/**
 * Lab checks for the branding path. They re-run the Theme Linter on the practice
 * tenant's files, so passing means the theme the tenant would serve is fixed.
 * Over-fixes fail: deleting the brand colour instead of fixing it, resetting the
 * whole login page to IBM's default, or keeping the third-party script.
 */
import { lintTheme } from "@/lib/themes/engine";
import { blockBackground, contrastRatio, cssBlocks } from "@/lib/themes/contrast";
import { singleFile } from "@/lib/themes/package";
import type { SandboxState } from "@/lib/server/sandbox/state";
import { LOGIN_PAGE, PARTNER_THEME, STYLE_PAGE, TEAM_BRANDING } from "@/lib/server/sandbox/themes";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

const file = (s: SandboxState, theme: string, p: string) => s.themeFiles[theme]?.files[p];
const savedTo = (theme: string, p: string, hint: string): Check => (s) =>
  s.themeSaves.some((x) => x.themeId === theme && x.templatePath === p) ? { passed: true } : { passed: false, detail: hint };
const findings = (p: string, text: string | undefined) => (text === undefined ? [] : lintTheme(singleFile(p, text)).findings);

export const THEME_LAB_CHECKS: Record<string, Check> = {
  "theme-contrast-saved": savedTo(PARTNER_THEME, STYLE_PAGE, "Save page_style.css on the Partner Portal theme."),
  "theme-contrast-passes": (s) => {
    const css = file(s, PARTNER_THEME, STYLE_PAGE);
    const bad = findings(STYLE_PAGE, css).filter((f) => f.ruleId === "THEME-A01");
    return bad.length ? { passed: false, detail: bad[0].detail } : { passed: true };
  },
  "theme-contrast-kept-brand": (s) => {
    const css = file(s, PARTNER_THEME, STYLE_PAGE) ?? "";
    const btn = cssBlocks(css).find((b) => /\.login-main\s+button/.test(b.selector) && b.decls.get("color") && blockBackground(b));
    if (!btn) return { passed: false, detail: "Keep a branded .login-main button rule (colour and background); fix its colours rather than deleting it." };
    const r = contrastRatio(btn.decls.get("color")!, blockBackground(btn)!);
    return r !== null && r >= 4.5 ? { passed: true } : { passed: false, detail: `The button is ${r}:1.` };
  },
  "theme-login-saved": savedTo("default", LOGIN_PAGE, "Save the login page on the default theme."),
  "theme-login-no-third-party": (s) => {
    const f = findings(LOGIN_PAGE, file(s, "default", LOGIN_PAGE)).filter((x) => x.ruleId === "THEME-S01");
    return f.length ? { passed: false, detail: "The login page still loads a script from another site." } : { passed: true };
  },
  "theme-login-works": (s) => {
    const html = file(s, "default", LOGIN_PAGE);
    if (html === undefined) return { passed: false, detail: "The login page isn't customised any more. Fix the customised page instead of resetting it." };
    const f = findings(LOGIN_PAGE, html).filter((x) => x.ruleId === "THEME-R01" || x.ruleId === "THEME-R02");
    return f.length ? { passed: false, detail: f.map((x) => x.detail).join(" ") } : { passed: true };
  },
  "theme-login-not-reset": (s) => {
    const html = file(s, "default", LOGIN_PAGE);
    if (html === undefined) return { passed: false, detail: "Fix the page rather than deleting the customisation." };
    return html.includes(TEAM_BRANDING)
      ? { passed: true }
      : { passed: false, detail: "The team's service-desk line is gone. Remove only the widget and restore what it broke." };
  },
};
