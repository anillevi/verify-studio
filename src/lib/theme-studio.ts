/**
 * Theme Studio helpers (Phase 5.2): a brand helper that writes page_style.css
 * overrides for the selectors IBM's stylesheet-override guide uses, and an offline
 * preview of a theme page with a strict Content-Security-Policy.
 *
 * The preview isn't the tenant's rendering: stateless.css and IBM's scripts aren't
 * loaded, placeholders are filled with sample values, and no script runs. To see the
 * real page, open login?runtime=true&themeId=… on the tenant (IBM's documented test).
 */
import { parseLabels } from "@/lib/themes/package";

export interface BrandTokens {
  primary: string;
  primaryText: string;
  link: string;
  pageBg: string;
  text: string;
  radiusPx: number;
}

export const BRAND_PRESETS: { id: string; name: string; tokens: BrandTokens }[] = [
  { id: "ibm-blue", name: "IBM blue", tokens: { primary: "#0f62fe", primaryText: "#ffffff", link: "#0f62fe", pageBg: "#ffffff", text: "#161616", radiusPx: 0 } },
  { id: "acme-purple", name: "Purple (IBM guide sample)", tokens: { primary: "#810ffe", primaryText: "#fefefe", link: "#6929c4", pageBg: "#ffffff", text: "#161616", radiusPx: 4 } },
  { id: "forest", name: "Forest", tokens: { primary: "#0e6027", primaryText: "#ffffff", link: "#0e6027", pageBg: "#f4f4f4", text: "#161616", radiusPx: 6 } },
  { id: "dark", name: "Dark page", tokens: { primary: "#78a9ff", primaryText: "#161616", link: "#a6c8ff", pageBg: "#161616", text: "#f4f4f4", radiusPx: 4 } },
];

const START = "/* Verify Studio brand: start */";
const END = "/* Verify Studio brand: end */";

/** The brand block. Selectors are from IBM's stylesheet-override guide. */
export function brandCss(t: BrandTokens): string {
  return `${START}
/* Login button on login page */
.login-main button {
  background-color: ${t.primary};
  color: ${t.primaryText};
  border-radius: ${t.radiusPx}px;
}
/* Various buttons in the end user UI */
button.cs-button, a.cs-link-button, a.bx--btn--primary {
  background-color: ${t.primary} !important;
  color: ${t.primaryText} !important;
}
body {
  background-color: ${t.pageBg};
  color: ${t.text};
}
a.bx--link, a.method-action {
  color: ${t.link};
  background-color: ${t.pageBg};
}
${END}`;
}

/** Puts the brand block into page_style.css, replacing an earlier one and keeping everything else. */
export function applyBrand(css: string, t: BrandTokens): string {
  const s = css.indexOf(START);
  const e = css.indexOf(END);
  const block = brandCss(t);
  if (s >= 0 && e > s) return css.slice(0, s) + block + css.slice(e + END.length);
  return `${css.replace(/\s*$/, "")}\n\n${block}\n`;
}

/**
 * Strict policy for the preview: nothing loads or runs (no scripts, no network,
 * no forms, no frames). Images only from data: URIs. Paired with sandbox="" on the iframe.
 */
export const PREVIEW_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'";

const SAMPLE: Record<string, string> = {
  ACTION: "#",
  THEME_ID: "preview",
  LANG: "en",
  USERNAME: "",
  ERROR_MESSAGE: "",
};

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Builds the preview document: placeholders filled with samples (header and footer
 * from the given parts), labels from the theme's labels file, CSS inlined, every
 * script, link, iframe and outside image removed, and the CSP meta tag first in head.
 */
export function buildPreviewDoc(opts: { html: string; css: string; labels?: string; header?: string; footer?: string; error?: string }): string {
  const labels = opts.labels ? parseLabels(opts.labels) : new Map<string, string>();
  const fill = (s: string) =>
    s
      .replace(/@PAGE_HEADER@/g, opts.header ?? "")
      .replace(/@PAGE_FOOTER@/g, opts.footer ?? "")
      .replace(/@ERROR_MESSAGE@/g, escapeHtml(opts.error ?? ""))
      .replace(/@([A-Z][A-Z0-9_]*)(?::[^@]*)?@/g, (_, k: string) => escapeHtml(SAMPLE[k] ?? ""))
      .replace(/\$([A-Z][A-Z0-9_]{2,})\$/g, (m, k: string) => escapeHtml(labels.get(k) ?? k.replace(/_/g, " ").toLowerCase()));
  let doc = fill(opts.html)
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<script\b[^>]*\/?>/gi, "")
    .replace(/<(iframe|object|embed|base)\b[\s\S]*?(<\/\1\s*>|\/?>)/gi, "")
    .replace(/<link\b[^>]*>/gi, "")
    .replace(/<meta[^>]*http-equiv\s*=\s*["']?(refresh|content-security-policy)[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/<img\b([^>]*)\bsrc\s*=\s*["'](?!data:)[^"']*["']/gi, "<img$1 src=\"\"");
  const head = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}"><style>${PREVIEW_BASE_CSS}</style><style>${opts.css.replace(/</g, "\\3C ")}</style>`;
  doc = /<head[^>]*>/i.test(doc) ? doc.replace(/<head[^>]*>/i, (m) => `${m}${head}`) : `<!DOCTYPE html><html><head>${head}</head><body>${doc}</body></html>`;
  return doc;
}

/** Stand-in for the layout stateless.css gives these classes, so the preview is readable. */
const PREVIEW_BASE_CSS = `body{margin:0;font-family:"IBM Plex Sans",system-ui,sans-serif;background:#fff;color:#161616}
.cs-content{max-width:420px;margin:32px auto;padding:24px}
.heading img{height:32px}
.login-fields{display:flex;flex-direction:column;gap:8px}
.login-fields input{padding:10px;border:0;border-bottom:1px solid #8d8d8d;background:#f4f4f4;font-size:14px}
.login-main button{margin-top:16px;padding:12px 16px;border:0;background:#0f62fe;color:#fff;font-size:14px;text-align:left}
.login-error-text{color:#da1e28;font-size:13px}
.login-footer{margin-top:32px;font-size:12px;color:#525252}`;
