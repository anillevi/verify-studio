/**
 * Theme Linter rules (Phase 5.2). Versioned data with sources, like Posture and Flow
 * rules. Every rule compares against IBM's master theme (master-index.json): run on
 * the master package it raises nothing (themes.test.ts), so a finding is something
 * the admin changed, not something IBM ships.
 */
import { MASTER_INDEX, STYLE_FILE, parseLabels, type ThemeFile, type ThemePackage } from "./package";
import { blockBackground, contrastRatio, cssBlocks } from "./contrast";

export type ThemeSeverity = "critical" | "high" | "medium" | "low";
export type ThemeCategory = "package" | "runtime" | "security" | "accessibility";

export interface ThemeHit {
  path?: string;
  detail: string;
}

export interface ThemeRule {
  id: string;
  version: number;
  title: string;
  severity: ThemeSeverity;
  category: ThemeCategory;
  why: string;
  fix: string;
  sources: { label: string; url: string }[];
  check: (p: ThemePackage) => ThemeHit[];
}

const G = "https://docs.verify.ibm.com/verify/docs";
const SRC = {
  themes: { label: "IBM: Managing themes", url: `${G}/branding-and-customization-managing-themes` },
  css: { label: "IBM: Stylesheet override", url: `${G}/branding-and-customization-stylesheet-override` },
  contrast: { label: "WCAG 2.2 SC 1.4.3 Contrast (Minimum)", url: "https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html" },
  lang: { label: "WCAG 2.2 SC 3.1.1 Language of Page", url: "https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html" },
  alt: { label: "WCAG 2.2 SC 1.1.1 Non-text Content", url: "https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html" },
  zoom: { label: "WCAG 2.2 SC 1.4.4 Resize Text", url: "https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html" },
  autocomplete: { label: "WCAG 2.2 SC 1.3.5 Identify Input Purpose", url: "https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html" },
  sri: { label: "MDN: Subresource Integrity", url: "https://developer.mozilla.org/en-US/docs/Web/Security/Subresource_Integrity" },
  xss: { label: "OWASP: XSS prevention cheat sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html" },
  clickjack: { label: "OWASP: Clickjacking defense", url: "https://cheatsheetseries.owasp.org/cheatsheets/Clickjacking_Defense_Cheat_Sheet.html" },
};

const html = (p: ThemePackage) => p.files.filter((f) => f.text !== undefined && /\.html?$/i.test(f.path));
const master = (f: ThemeFile) => MASTER_INDEX.templates[f.key];
const count = (re: RegExp, s: string) => (s.match(re) ?? []).length;

/** Login and MFA pages: where credentials are typed. */
const isAuthPage = (f: ThemeFile) => f.path.startsWith("authentication/");

export const THEME_RULES: ThemeRule[] = [
  {
    id: "THEME-P01",
    version: 1,
    title: "Files outside templates/",
    severity: "high",
    category: "package",
    why: "IBM's package has a single templates folder at the root. Zipping the folder that contains templates (or a Mac's __MACOSX) adds paths the tenant ignores, so your changes don't apply.",
    fix: "From inside the theme folder, run zip -r theme.zip templates.",
    sources: [SRC.themes],
    check: (p) => (p.stray.length ? [{ detail: `${p.stray.length} entr${p.stray.length === 1 ? "y is" : "ies are"} outside templates/: ${p.stray.slice(0, 3).join(", ")}${p.stray.length > 3 ? "…" : ""}` }] : []),
  },
  {
    id: "THEME-P02",
    version: 1,
    title: "File isn't a Verify template",
    severity: "medium",
    category: "package",
    why: "The tenant only renders files at the paths its master theme uses. A misspelt folder or file name is silently ignored and the page keeps the default look.",
    fix: "Compare the path with the master theme (download it with themeId master) and rename the file.",
    sources: [SRC.themes],
    check: (p) => p.files.filter((f) => !f.known).map((f) => ({ path: f.path, detail: "Not a path in IBM's master theme." })),
  },
  {
    id: "THEME-P03",
    version: 1,
    title: "Locale folder IBM doesn't use",
    severity: "medium",
    category: "package",
    why: "Pages are picked by locale folder (default, fr, pt_BR…). A folder such as en-US or pt-br isn't one the tenant looks in, so that language falls back to default.",
    fix: `Use one of: ${MASTER_INDEX.locales.join(", ")}.`,
    sources: [SRC.themes],
    check: (p) =>
      p.files.filter((f) => f.known && f.locale && !MASTER_INDEX.locales.includes(f.locale)).map((f) => ({ path: f.path, detail: `Locale folder '${f.locale}'.` })),
  },
  {
    id: "THEME-R01",
    version: 1,
    title: "Page lost a placeholder the tenant fills in",
    severity: "high",
    category: "runtime",
    why: "The tenant replaces @NAME@ placeholders when it renders a page. Removing @ACTION@ or @ERROR_MESSAGE@ from a login page breaks sign-in or hides errors, and nothing warns you.",
    fix: "Put the missing placeholders back where IBM's master page has them.",
    sources: [SRC.themes],
    check: (p) =>
      html(p).flatMap((f) => {
        const need = (master(f)?.macros ?? []).filter((m) => ["ACTION", "ERROR_MESSAGE", "PAGE_HEADER", "PAGE_FOOTER", "THEME_ID"].includes(m) || m.startsWith("TOKEN"));
        const lost = need.filter((m) => !f.text!.includes(`@${m}@`) && !(m.startsWith("TOKEN") && f.text!.includes(`@${m.split(":")[0]}`)));
        return lost.length ? [{ path: f.path, detail: `Missing ${lost.map((m) => `@${m}@`).join(", ")}.` }] : [];
      }),
  },
  {
    id: "THEME-R02",
    version: 1,
    title: "Page lost one of IBM's scripts",
    severity: "high",
    category: "runtime",
    why: "Login and MFA pages load IBM scripts (common.js, the page's own script) that submit the form and run the method. Without them the page shows but nothing works.",
    fix: "Keep the script tags IBM's master page has; IBM's templates say 'do not move JS code from here'.",
    sources: [SRC.themes],
    check: (p) =>
      html(p).flatMap((f) => {
        const lost = (master(f)?.scripts ?? []).filter((s) => !f.text!.includes(s));
        return lost.length ? [{ path: f.path, detail: `Missing ${lost.map((s) => s.split("/").pop()).join(", ")}.` }] : [];
      }),
  },
  {
    id: "THEME-R03",
    version: 1,
    title: "Label used but not defined",
    severity: "medium",
    category: "runtime",
    why: "$KEY$ labels come from template_labels.properties. A label that isn't defined there or in IBM's list shows the raw $KEY$ text to users.",
    fix: "Add the key to common/labels/default/template_labels.properties (and each language you ship).",
    sources: [SRC.themes],
    check: (p) => {
      // IBM's own German notification e-mails use $PRODUKT_NAME$, which no labels file defines
      // (seen in the master theme, 2026-12-17). It's IBM's, so it isn't reported.
      const defined = new Set([...MASTER_INDEX.labels, "PRODUKT_NAME"]);
      for (const f of p.files) if (f.text && f.path.endsWith("template_labels.properties")) for (const k of parseLabels(f.text).keys()) defined.add(k);
      return html(p).flatMap((f) => {
        const used = [...new Set([...f.text!.matchAll(/\$([A-Z][A-Z0-9_]{2,})\$/g)].map((m) => m[1]))];
        const miss = used.filter((k) => !defined.has(k));
        return miss.length ? [{ path: f.path, detail: `Undefined: ${miss.slice(0, 5).map((k) => `$${k}$`).join(", ")}.` }] : [];
      });
    },
  },
  {
    id: "THEME-S01",
    version: 1,
    title: "Script from another site on a sign-in page",
    severity: "critical",
    category: "security",
    why: "A script on a login page can read the password as it's typed. One from a CDN or analytics site runs with full access, and if that site is compromised so is every sign-in.",
    fix: "Serve scripts from the tenant (IBM's pages use /authsvc/… and /usc/… paths) or remove them. If you must, pin the exact file with integrity=\"sha384-…\".",
    sources: [SRC.xss, SRC.sri],
    check: (p) =>
      html(p)
        .filter(isAuthPage)
        .flatMap((f) =>
          [...f.text!.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']((?:https?:)?\/\/[^"']+)["'][^>]*>/gi)]
            .filter((m) => !/\bintegrity\s*=/.test(m[0]) && !m[1].includes("@TENANT"))
            .map((m) => ({ path: f.path, detail: `Loads ${m[1].slice(0, 80)}.` }))
        ),
  },
  {
    id: "THEME-S02",
    version: 1,
    title: "Form posts somewhere other than the tenant",
    severity: "critical",
    category: "security",
    why: "IBM's forms post to @ACTION@ (or another tenant placeholder) or the same page. A form with a fixed outside URL sends the username and password to that site.",
    fix: "Set the form's action back to what IBM's master page uses.",
    sources: [SRC.xss],
    check: (p) =>
      html(p).flatMap((f) =>
        [...f.text!.matchAll(/<form\b[^>]*\baction\s*=\s*["']([^"']*)["']/gi)]
          .filter((m) => /^(?:https?:)?\/\//i.test(m[1]) && !m[1].includes("@"))
          .map((m) => ({ path: f.path, detail: `action="${m[1].slice(0, 80)}".` }))
      ),
  },
  {
    id: "THEME-S03",
    version: 1,
    title: "New inline script or event handler",
    severity: "medium",
    category: "security",
    why: "Inline code is the usual way injected content runs, and a strict Content-Security-Policy blocks it. IBM's pages have a few; each new one is code to review on a page that handles passwords.",
    fix: "Move the code into a reviewed file, or remove it. Never build HTML from @MACRO@ values in script.",
    sources: [SRC.xss],
    check: (p) =>
      html(p).flatMap((f) => {
        const b = master(f)?.base ?? {};
        const inl = count(/<script(?![^>]*\bsrc=)[^>]*>/gi, f.text!) - (b.inline ?? 0);
        const h = count(/\son[a-z]+\s*=/gi, f.text!) - (b.handlers ?? 0);
        const d: string[] = [];
        if (inl > 0) d.push(`${inl} new inline script${inl > 1 ? "s" : ""}`);
        if (h > 0) d.push(`${h} new on…= handler${h > 1 ? "s" : ""}`);
        return d.length ? [{ path: f.path, detail: `${d.join(", ")} compared with IBM's page.` }] : [];
      }),
  },
  {
    id: "THEME-S04",
    version: 1,
    title: "Frame added to a page",
    severity: "high",
    category: "security",
    why: "An iframe on a sign-in page can show another site's content as if it were the login. IBM's authentication pages don't use frames for their own content.",
    fix: "Remove the iframe. Link to other content instead.",
    sources: [SRC.clickjack],
    check: (p) => html(p).filter((f) => /<iframe\b/i.test(f.text!) && !master(f)?.base?.iframe).map((f) => ({ path: f.path, detail: "Contains <iframe>." })),
  },
  {
    id: "THEME-A01",
    version: 1,
    title: "Text colour fails contrast",
    severity: "high",
    category: "accessibility",
    why: "Normal text needs at least 4.5:1 against its background. Low-contrast sign-in buttons and labels lock out users with low vision and fail accessibility audits.",
    fix: "Darken the text or the background until the ratio is at least 4.5:1.",
    sources: [SRC.contrast, SRC.css],
    check: (p) =>
      p.files
        .filter((f) => f.text !== undefined && f.path.endsWith(".css"))
        .flatMap((f) =>
          cssBlocks(f.text!).flatMap((b) => {
            const fg = b.decls.get("color");
            const bg = blockBackground(b);
            if (!fg || !bg) return [];
            const r = contrastRatio(fg, bg);
            return r !== null && r < 4.5 ? [{ path: f.path, detail: `${b.selector.slice(0, 60)}: ${r}:1 (${fg} on ${bg}).` }] : [];
          })
        ),
  },
  {
    id: "THEME-A02",
    version: 1,
    title: "Page lost its language",
    severity: "medium",
    category: "accessibility",
    why: "Screen readers use <html lang> to pick a voice. IBM's page sets it; without it a French page is read with English pronunciation.",
    fix: "Keep lang on the html element.",
    sources: [SRC.lang],
    check: (p) =>
      html(p)
        .filter((f) => master(f)?.base?.lang && !/<html[^>]*\blang\s*=/i.test(f.text!))
        .map((f) => ({ path: f.path, detail: "<html> has no lang." })),
  },
  {
    id: "THEME-A03",
    version: 1,
    title: "New image without alt text",
    severity: "medium",
    category: "accessibility",
    why: "A logo or icon with no alt is read as its file name, or skipped, so screen reader users don't know whose sign-in page this is.",
    fix: "Add alt=\"Acme sign-in\" to meaningful images, or alt=\"\" to decorative ones.",
    sources: [SRC.alt],
    check: (p) =>
      html(p).flatMap((f) => {
        const n = count(/<img(?![^>]*\balt\s*=)[^>]*>/gi, f.text!) - (master(f)?.base?.noAlt ?? 0);
        return n > 0 ? [{ path: f.path, detail: `${n} new image${n > 1 ? "s" : ""} without alt.` }] : [];
      }),
  },
  {
    id: "THEME-A04",
    version: 1,
    title: "Zoom is turned off",
    severity: "medium",
    category: "accessibility",
    why: "user-scalable=no or maximum-scale=1 stops people zooming the sign-in page on a phone. IBM's pages allow zoom.",
    fix: "Use <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">.",
    sources: [SRC.zoom],
    check: (p) =>
      html(p)
        .filter((f) => /<meta[^>]*viewport[^>]*(user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b)/i.test(f.text!))
        .map((f) => ({ path: f.path, detail: "Viewport blocks zoom." })),
  },
  {
    id: "THEME-A05",
    version: 1,
    title: "Hidden focus outline",
    severity: "medium",
    category: "accessibility",
    why: "outline: none on buttons, links or inputs with no replacement means keyboard users can't see where they are on the sign-in form.",
    fix: "Keep the outline, or replace it in :focus-visible with a clear border or box-shadow.",
    sources: [{ label: "WCAG 2.2 SC 2.4.7 Focus Visible", url: "https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html" }],
    check: (p) =>
      p.files
        .filter((f) => f.text !== undefined && f.path.endsWith(".css"))
        .flatMap((f) =>
          cssBlocks(f.text!)
            .filter((b) => /^(none|0)\b/.test(b.decls.get("outline") ?? "") && /(button|input|a\b|:focus|\*)/.test(b.selector))
            .filter((b) => !(b.decls.has("box-shadow") || b.decls.has("border")))
            .map((b) => ({ path: f.path, detail: `${b.selector.slice(0, 60)} removes the outline.` }))
        ),
  },
];

export const STYLE_PATH = STYLE_FILE;
