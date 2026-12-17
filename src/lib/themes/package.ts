/**
 * A Verify theme package as IBM documents it ("Managing themes"): a zip whose root
 * folder is templates/, then authentication | common | notifications | user_flows,
 * then the template's folders, then a locale folder (default, fr, pt_BR…), then the file.
 * Labels ($KEY$) come from common/labels/{locale}/template_labels.properties; macros
 * (@NAME@) are filled in by the tenant when it renders the page.
 */
import MASTER from "./master-index.json";
import { readZip, ZipError, type ZipEntry } from "./zip";

export interface MasterTemplate {
  macros?: string[];
  scripts?: string[];
  locales: "all" | string[];
  /** What IBM's own master copy already contains, so rules don't flag it. */
  base?: { lang?: number; noAlt?: number; inline?: number; handlers?: number; iframe?: number };
}

export const MASTER_INDEX = MASTER as unknown as {
  source: string;
  locales: string[];
  templates: Record<string, MasterTemplate>;
  labels: string[];
};
export const TOP_FOLDERS = ["authentication", "common", "notifications", "user_flows"] as const;
export const LABELS_FILE = "common/labels/{locale}/template_labels.properties";
export const STYLE_FILE = "common/page_components/default/page_style.css";

export interface ThemeFile {
  /** Path inside templates/ (what the single-file API calls templatePath). */
  path: string;
  /** Path with the locale folder replaced by {locale}, to match IBM's master list. */
  key: string;
  locale: string;
  size: number;
  text?: string;
  bytes: Uint8Array;
  /** The master theme has this template. */
  known: boolean;
}

export interface ThemePackage {
  files: ThemeFile[];
  /** Entries outside templates/, or in the wrong place. */
  stray: string[];
  totalBytes: number;
  locales: string[];
}

const TEXT = /\.(html?|css|txt|xml|properties|svg|json|js)$/i;
const dec = new TextDecoder("utf-8", { fatal: false });

export function templateKey(path: string): { key: string; locale: string } {
  const parts = path.split("/");
  if (parts.length < 3) return { key: path, locale: "" };
  const locale = parts[parts.length - 2];
  return { key: [...parts.slice(0, -2), "{locale}", parts[parts.length - 1]].join("/"), locale };
}

export function fromEntries(entries: { path: string; bytes: Uint8Array }[]): ThemePackage {
  const files: ThemeFile[] = [];
  const stray: string[] = [];
  let total = 0;
  for (const e of entries) {
    total += e.bytes.length;
    if (/(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(e.path)) {
      stray.push(e.path);
      continue;
    }
    if (!e.path.startsWith("templates/")) {
      stray.push(e.path);
      continue;
    }
    const path = e.path.slice("templates/".length);
    const { key, locale } = templateKey(path);
    files.push({
      path,
      key,
      locale,
      size: e.bytes.length,
      bytes: e.bytes,
      text: TEXT.test(path) ? dec.decode(e.bytes) : undefined,
      known: key in MASTER_INDEX.templates,
    });
  }
  const locales = [...new Set(files.map((f) => f.locale).filter(Boolean))].sort();
  return { files, stray, totalBytes: total, locales };
}

export async function parseThemeZip(buf: Uint8Array): Promise<ThemePackage> {
  let entries: ZipEntry[];
  try {
    entries = await readZip(buf);
  } catch (e) {
    throw e instanceof ZipError ? e : new ZipError("Couldn't read the zip.");
  }
  return fromEntries(entries);
}

/** One file as a package (the single-file API: PUT /v1.0/branding/themes/{themeId}/{templatePath}). */
export function singleFile(path: string, text: string): ThemePackage {
  return fromEntries([{ path: `templates/${path}`, bytes: new TextEncoder().encode(text) }]);
}

/** Labels defined in a properties file: $KEY$=value lines. */
export function parseLabels(text: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    m.set(t.slice(0, i).trim().replace(/^\$|\$$/g, ""), t.slice(i + 1).trim());
  }
  return m;
}
