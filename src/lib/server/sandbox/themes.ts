/**
 * Practice-tenant themes. Files are kept per theme as text; anything not customised
 * falls back to the master copy (a small set of IBM-shaped pages built here, since
 * IBM's package isn't bundled). Serves the documented endpoints:
 *   GET /v1.0/branding/themes, GET …/{themeId}[?customized_only=true] (zip),
 *   GET/PUT/DELETE …/{themeId}/{templatePath} (PUT is multipart field "file").
 *
 * Lab "theme-contrast": the partner theme's page_style.css makes the sign-in button
 * light blue on white text (2.1:1). Lab "theme-broken-login": someone pasted a
 * vendor's chat widget into the login page and removed @ERROR_MESSAGE@ and IBM's
 * login script while tidying, so errors vanish and sign-in doesn't submit.
 */
import { writeZip } from "@/lib/themes/zip";
import type { SandboxState } from "@/lib/server/sandbox/state";

export interface SandboxThemeFiles {
  /** templatePath → text. Only customised files. */
  files: Record<string, string>;
}

export const LOGIN_PAGE = "authentication/login/cloud_directory/user_login/default/cloud_directory_login.html";
export const STYLE_PAGE = "common/page_components/default/page_style.css";
export const PARTNER_THEME = "theme-partner-portal";

export { MASTER_LOGIN } from "@/lib/themes/sample-pages";
import { MASTER_LOGIN } from "@/lib/themes/sample-pages";

export const MASTER_STYLE = `/* css for customization
   Add styling here to override classes from <tenant>/usc/css/stateless.css 
*/
`;

const MASTER_FILES: Record<string, string> = {
  [LOGIN_PAGE]: MASTER_LOGIN,
  [STYLE_PAGE]: MASTER_STYLE,
  "common/page_components/default/page_header.html": `<div class='heading'>\n      <img src="template/v1.0/static/logo.svg?themeId=@THEME_ID@">  \n</div>\n`,
  "common/page_components/default/page_footer.html": `<footer class="login-footer" role="contentinfo">\n        <span id="login-copyright-0">$COPYRIGHT_LICENSED$</span>\n</footer>\n`,
};

export const LOW_CONTRAST_CSS = `${MASTER_STYLE}
/* Partner Portal brand: Acme sky blue */
.login-main button {
  background-color: #7fb3ff;
  color: #ffffff;
}
a.bx--link {
  color: #0f62fe;
}
`;

/** The team's own branding on the login page; a fix must keep it. */
export const TEAM_BRANDING = `<p class="login-help">Need help? Call the Acme service desk on extension 4357.</p>`;

export const BROKEN_LOGIN = MASTER_LOGIN.replace("        @PAGE_FOOTER@", `        ${TEAM_BRANDING}\n        @PAGE_FOOTER@`).replace(`<meta name="errorMessage" content="@ERROR_MESSAGE@">\n`, "")
  .replace(`    <script type="text/javascript" src="/authsvc/mtfim/sps/static/v1/basicldapuser_login.js"></script>\n`, "")
  .replace("</body>", `    <!-- ChatAssist support widget -->\n    <script src="https://widget.chatassist.example/v2/loader.js"></script>\n</body>`);

export function defaultThemeFiles(): Record<string, SandboxThemeFiles> {
  return { default: { files: {} }, [PARTNER_THEME]: { files: {} } };
}

export const masterFile = (p: string) => MASTER_FILES[p];

/** The "file" part of a multipart body, split on the body's own boundary line. */
export function multipartFilePart(body: string): string | undefined {
  const first = body.split(/\r?\n/, 1)[0];
  if (!first.startsWith("--")) return undefined;
  for (const part of body.split(first)) {
    const head = /^\r?\n([\s\S]*?)\r?\n\r?\n/.exec(part);
    if (!head || !/name="file"/.test(head[1])) continue;
    return part.slice(head[0].length).replace(/\r?\n$/, "");
  }
  return undefined;
}

type R = { status: number; data: unknown; headers?: Record<string, string> };
const bad = (status: number, messageId: string, messageDescription: string): R => ({ status, data: { messageId, messageDescription } });

export function handleThemes(s: SandboxState, method: string, seg: string[], q: URLSearchParams, body: unknown): R | null {
  if (!(seg[0] === "v1.0" && seg[1] === "branding" && seg[2] === "themes")) return null;
  const id = seg[3];
  if (!id) {
    if (method !== "GET") return null;
    const list = s.themes.map((t) => ({ id: t.id, name: t.name, description: t.description }));
    return { status: 200, data: { count: list.length, limit: 200, page: 1, total: list.length, themeRegistrations: list } };
  }
  const isMaster = id === "master";
  const theme = isMaster ? { files: {} } : s.themeFiles[id];
  if (!theme) return bad(404, "CSIAZ3056E", `The theme ${id} was not found.`);
  const tp = seg.slice(4).join("/");
  if (!tp) {
    if (method !== "GET") return null;
    const customOnly = q.get("customized_only") === "true";
    const paths = customOnly ? Object.keys(theme.files) : [...new Set([...Object.keys(MASTER_FILES), ...Object.keys(theme.files)])];
    if (!paths.length) return bad(404, "CSIAZ3056E", "No customized templates were found for the theme.");
    const enc = new TextEncoder();
    const zip = writeZip(paths.sort().map((p) => ({ path: `templates/${p}`, bytes: enc.encode(theme.files[p] ?? MASTER_FILES[p]) })));
    return { status: 200, data: zip, headers: { "content-type": "application/octet-stream" } };
  }
  if (method === "GET") {
    const text = theme.files[tp] ?? MASTER_FILES[tp];
    return text === undefined ? bad(404, "CSIAZ3056E", `The template ${tp} was not found.`) : { status: 200, data: text, headers: { "content-type": "text/plain" } };
  }
  if (isMaster) return bad(403, "CSIAZ3057E", "The master theme can't be changed.");
  if (method === "PUT") {
    const text = typeof body === "string" ? multipartFilePart(body) : undefined;
    if (text === undefined) return bad(400, "CSIAZ3001E", "Send the file as multipart/form-data field 'file'.");
    theme.files[tp] = text;
    s.themeSaves.push({ themeId: id, templatePath: tp });
    const reg = s.themes.find((t) => t.id === id);
    if (reg) reg.lastModified = new Date().toISOString();
    return { status: 204, data: null };
  }
  if (method === "DELETE") {
    if (!(tp in theme.files)) return bad(404, "CSIAZ3056E", `The template ${tp} isn't customised.`);
    delete theme.files[tp];
    return { status: 204, data: null };
  }
  return null;
}
