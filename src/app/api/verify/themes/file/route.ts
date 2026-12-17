import { NextResponse } from "next/server";
import { verifyApiGetBytes, verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { isTenantWritable, safeModeBlockedPayload } from "@/lib/server/safe-mode";
import {
  auditTheme,
  backupTemplate,
  checkTemplatePath,
  gateTemplate,
  MAX_TEMPLATE_BYTES,
  multipartFile,
  themeFilePath,
} from "@/lib/server/themes";

export const dynamic = "force-dynamic";

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const badReq = (m: string) => NextResponse.json({ messageId: "VS_THEMES_BAD_REQUEST", messageDescription: m }, { status: 400 });
type Err = { status?: number; messageId?: string; messageDescription?: string };

/** GET /api/verify/themes/file?themeId=…&path=… — one template (readTemplates or manageTemplates). */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const tenantId = resolveTenantIdFromSearch(sp);
  const themeId = sp.get("themeId") ?? "";
  const tp = sp.get("path") ?? "";
  if (!ID.test(themeId)) return badReq("Send a themeId.");
  const bad = checkTemplatePath(tp);
  if (bad) return badReq(bad);
  try {
    const r = await verifyApiGetBytes(tenantId, themeFilePath(themeId, tp));
    return NextResponse.json({ themeId, path: tp, text: new TextDecoder().decode(r.bytes) });
  } catch (e) {
    const err = e as Err;
    return NextResponse.json({ messageId: err.messageId ?? "VS_THEMES_ERROR", messageDescription: err.messageDescription ?? "Couldn't read the file." }, { status: err.status ?? 502 });
  }
}

interface PutBody {
  tenantId?: string;
  demoMode?: boolean;
  themeId?: string;
  path?: string;
  text?: string;
}

/**
 * PUT /api/verify/themes/file — saves one template with
 * PUT /v1.0/branding/themes/{themeId}/{templatePath} (multipart "file"; manageTemplates).
 * Live tenants: needs a Safe Mode unlock, refuses the master theme and any file whose lint
 * has a critical or high finding, and keeps the previous version before replacing it.
 * IBM: templates are "immediately live in production". Every attempt is audited.
 */
export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as PutBody;
  const tenantId = resolveTenantId(body);
  const live = !isSandboxTenantId(tenantId);
  const themeId = String(body.themeId ?? "");
  const tp = String(body.path ?? "");
  const text = typeof body.text === "string" ? body.text : undefined;
  if (!ID.test(themeId)) return badReq("Send a themeId.");
  const badPath = checkTemplatePath(tp);
  if (badPath) return badReq(badPath);
  if (text === undefined) return badReq("Send the file text.");
  const bytes = new TextEncoder().encode(text).length;
  const refuse = (status: number, messageId: string, messageDescription: string, extra: Record<string, unknown> = {}) => {
    if (live) auditTheme({ tenantId, themeId, templatePath: tp, outcome: "refused", messageId, bytes });
    return NextResponse.json({ messageId, messageDescription, ...extra }, { status });
  };
  if (bytes > MAX_TEMPLATE_BYTES) return refuse(413, "VS_THEMES_TOO_LARGE", `Keep a template under ${MAX_TEMPLATE_BYTES / 1024} KB.`);
  if (themeId === "master") return refuse(403, "VS_THEMES_MASTER_READ_ONLY", "The master theme is IBM's original. Change the default theme or your own.");

  const gate = gateTemplate(tp, text);
  if (!gate.ok) {
    return refuse(422, "VS_THEMES_LINT_BLOCKED", "Fix the critical and high findings first: this file would go live for every user.", { findings: gate.blocking });
  }
  if (live && !isTenantWritable(tenantId)) {
    const p = safeModeBlockedPayload();
    return refuse(p.status, p.messageId, p.messageDescription);
  }

  const apiPath = themeFilePath(themeId, tp);
  let backup: string | undefined;
  try {
    // Keep what's there now. A 404 means the file isn't customised and the tenant uses IBM's default.
    try {
      const prev = await verifyApiGetBytes(tenantId, apiPath);
      if (live) backup = backupTemplate(tenantId, themeId, tp, prev.bytes);
    } catch (e) {
      if ((e as Err).status !== 404) throw e;
    }
    const mp = multipartFile(tp.split("/").pop() ?? "file", text);
    await verifyApiRequest(tenantId, apiPath, { method: "PUT", body: mp.body, headers: { "Content-Type": mp.contentType } });
    if (live) auditTheme({ tenantId, themeId, templatePath: tp, outcome: "saved", bytes, backup });
    return NextResponse.json({ ok: true, calls: [`GET ${apiPath}`, `PUT ${apiPath}`], backup, findings: gate.findings });
  } catch (e) {
    const err = e as Err;
    if (live) auditTheme({ tenantId, themeId, templatePath: tp, outcome: "failed", messageId: err.messageId, bytes, backup });
    return NextResponse.json({ messageId: err.messageId ?? "VS_THEMES_SAVE_FAILED", messageDescription: err.messageDescription ?? "Save failed." }, { status: err.status ?? 502 });
  }
}
